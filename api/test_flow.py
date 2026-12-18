"""End-to-end smoke test against a local Compose stack. Cleans up only its own accounts."""
import html
import json
import re
import secrets
from urllib.parse import urlsplit

import httpx
import psycopg

from accounts import ORIGIN, accounts


class Gateway(httpx.HTTPTransport):
    def handle_request(self, req):
        # Keep public cookies, Host, Origin and redirect URLs, route to internal nginx.
        url = req.url
        assert url.host == 'localhost', 'Run the test on a local installation'
        req.url = url.copy_with(host='web', port=80)
        try:
            return super().handle_request(req)
        finally:
            req.url = url


def client():
    return httpx.Client(base_url=ORIGIN, transport=Gateway(), timeout=20, follow_redirects=True,
                        headers={'x-ritm':'1','origin':ORIGIN})


def ok(response, status=200):
    assert response.status_code == status, (response.request.url.path,response.status_code,
                                           response.text[:180] if 'json' in response.headers.get('content-type','') else '')
    return response


def auth(c, email, password):
    page = ok(c.get('/api/auth/start'))
    form = re.search('data-action="([^"]+)"',page.text)
    assert form, 'Missing themed form'
    target = html.unescape(form[1])
    # Chrome sends Secure cookies on localhost. Python's cookiejar does not.
    assert urlsplit(target).hostname == "localhost"
    for cookie in c.cookies.jar:
        if cookie.path.startswith('/kc/'):
            cookie.secure = False
    res = ok(c.post(target, data={'username':email,'password':password}))
    assert res.url.path=='/', ('Login failed',res.url.path, re.findall('data-error="([^"]+)"',res.text))
    return ok(c.get('/api/state')).json()['user']['email']


def run():
    who = 'ritm-smoke-' + secrets.token_hex(8)
    pwd = secrets.token_urlsafe(24)
    email, other = who+'@example.org', who+'-admin@example.org'
    ids = []
    try:
        with client() as c, client() as admin, client() as guest, psycopg.connect(autocommit=True) as db:
            ok(guest.get('/api/state'),401)
            ok(guest.post('/api/auth/request',json={'email':email},headers={'origin':'https://example.org'}),403)
            for browser,mail in [(c,email),(admin,other)]:
                signup=ok(browser.post('/api/auth/register',json={'name':'Проверка','email':mail,'password':pwd}))
                assert 'Max-Age=7776000' in signup.headers['set-cookie'] and 'HttpOnly' in signup.headers['set-cookie']
                person=ok(browser.get('/api/state')).json()['user']
                assert person['email']==mail and not person['admin']
                ids.append(person['id'])
            print('registration, cookie lifespan, CSRF: OK')
            ok(c.get('/api/admin/users'),403)
            db.execute('UPDATE people SET admin=true WHERE id=%s',(ids[1],))
            lid=ok(c.post('/api/lists',json={'name':'Проект','color':'green'})).json()['id']
            task={'title':'Документы','list_id':lid,'due':'2027-02-01','at_time':'09:42'}
            created=ok(c.post('/api/tasks',data={'data':json.dumps(task)}, files=[
                ('uploads',('тест.txt',b'private')),('uploads',('image.png',b'\x89PNG\r\n\x1a\n'))])).json()
            assert len(created['files'])==2
            file=next(f for f in created['files'] if f['name'].endswith('.txt'))
            url='/api/files/'+file['id']
            path='/api/tasks/'+created['id']
            assert ok(c.get(url)).content==b'private'
            ok(guest.get(url),401)
            ok(admin.get(url),404)
            ok(admin.put(path,data={'data':json.dumps(created)}),409)
            ok(admin.post('/api/tasks',data={'data':json.dumps(task)}),409)
            assert ok(admin.get('/api/state')).json()['tasks']==[]
            patch=dict(created,done=True,keep=[file['id']])
            changed=ok(c.put(path,data={'data':json.dumps(patch)})).json()
            assert changed['done'] and changed['files']==[file]
            ok(c.put(path,data={'data':json.dumps(patch)}),409)
            ok(c.delete('/api/lists/'+lid))
            assert ok(c.get('/api/state')).json()['tasks'][0]['list_id'] is None
            print('files, list ownership, isolation, revision checks: OK')
            rule = {'kind':'quarter_workday','days':[1,3,-1],'until':'2029-01-01'}
            payload = {'title':'Квартальная сверка','due':'2027-01-01','recurrence':rule}
            for invalid in [
                dict(payload,due=None), dict(payload,done=True),
                dict(payload,recurrence=dict(rule,until='2026-12-31')),
                dict(payload,recurrence=dict(rule,days=[67])),
                dict(payload,recurrence={'kind':'weekly','days':[0,1]}),
                dict(payload,recurrence={'kind':'monthly','days':[]}),
                dict(payload,recurrence={'kind':'interval','interval':0}),
                dict(payload,recurrence={'kind':'daily','states':{'2027-02-30':'done'}}),
            ]:
                ok(c.post('/api/tasks',data={'data':json.dumps(invalid)}),422)
            series = ok(c.post('/api/tasks',data={'data':json.dumps(payload)},
                               files={'uploads':('plan.txt',b'one file')})).json()
            series_url = '/api/tasks/'+series['id']
            assert series['recurrence']['days']==[1,3,-1] and not series['done']
            states = {'2027-01-01':'done','2027-01-05':'skip'}
            update = dict(series,recurrence=dict(rule,states=states),keep=[series['files'][0]['id']])
            ok(admin.put(series_url,data={'data':json.dumps(update)}),409)
            ok(c.put(series_url,data={'data':json.dumps(update)}))
            ok(c.put(series_url,data={'data':json.dumps(update)}),409)
            saved = next(t for t in ok(c.get('/api/state')).json()['tasks'] if t['id']==series['id'])
            assert saved['recurrence']['states']==states and saved['files']==series['files']
            assert ok(admin.get('/api/state')).json()['tasks']==[]
            ok(c.delete(series_url))
            assert len(ok(c.get('/api/state')).json()['tasks'])==1
            print('series, exceptions, shared files, conflicts and validation: OK')
            ok(c.post('/api/auth/logout'))
            ok(c.get('/api/state'),401)
            assert auth(c,email,pwd)==email
            print('logout and Keycloak PKCE sign-in with custom theme: OK')
            ok(guest.post('/api/auth/request',json={'email':email}))
            assert any(p['email']==email and p['requested_at'] for p in ok(admin.get('/api/admin/users')).json())
            def issue(kind):
                url=ok(admin.post('/api/admin/'+ids[0]+'/link/'+kind)).json()['url']
                return urlsplit(url).fragment.split('=')[1]
            magic=issue('login')
            ok(guest.post('/api/auth/use/login',json={'token':magic}))
            assert ok(guest.get('/api/state')).json()['user']['email']==email
            ok(guest.post('/api/auth/use/login',json={'token':magic}),400)
            stale=issue('login')
            token=issue('reset')
            ok(guest.post('/api/auth/use/login',json={'token':stale}),400)
            ok(guest.post('/api/auth/use/login',json={'token':token}),400)
            ok(guest.post('/api/auth/use/reset',json={'token':token,'password':pwd+'new'}))
            ok(c.get('/api/state'),401)
            ok(guest.get('/api/state'),401)
            ok(guest.post('/api/auth/use/reset',json={'token':token,'password':pwd}),400)
            assert auth(guest,email,pwd+'new')==email
            ok(guest.delete(path))
            ok(guest.get(url),404)
            print('admin recovery, magic links, replay protection, session revocation, new password: OK')
    finally:
        with psycopg.connect() as db:
            for mail in (email,other):
                for item in accounts('GET',params={'email':mail,'exact':'true'}).json():
                    if item['email']==mail:
                        accounts('DELETE','/'+item['id'])
                db.execute('DELETE FROM people WHERE email=%s',(mail,))


if __name__=='__main__':
    run()
