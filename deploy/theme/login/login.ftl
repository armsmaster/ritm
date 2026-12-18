<!doctype html>
<html lang="ru">
  <head>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <title>Вход · Ритм</title>
    <link rel="icon" href="/icon.svg"/>
    <link rel="stylesheet" href="/ui.css"/>
    <script type="module" src="/ui.js"></script>
  </head>
  <body>
    <div id="root" data-action="${url.loginAction}" data-email="${(login.username)!''}"
         <#if message?has_content>data-error="${message.summary}"</#if>></div>
  </body>
</html>
