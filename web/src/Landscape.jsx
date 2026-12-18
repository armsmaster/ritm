import React, {useLayoutEffect, useRef} from 'react'

// Reproducible variations in the lakeside forest, in SVG viewBox coordinates.
function grove(from, to, base, height, fill, count, seed) {
  let value = seed
  const random = () => ((value = value * 16807 % 2147483647) / 2147483647)
  return <g fill={fill}>
    {Array.from({length:count}, (_,i) => {
      const f = i/count, x = from + (to-from)*f
      const h = height(f) * (.35 + random()*.8)
      return <use key={i} href="#fir" transform={'translate(' + x + ',' + (base(f) + random()*2) + ') scale(' + h/100 + ')'}/>
    })}
  </g>
}

export default function Landscape() {
  const sun = useRef()
  useLayoutEffect(()=>{
    const node = sun.current
    const observer = new ResizeObserver(([entry])=>{
      const {width,height} = entry.contentRect
      if (width) node.setAttribute('rx',38*1050*height/(220*width))
    })
    observer.observe(node.ownerSVGElement)
    return ()=>observer.disconnect()
  },[])
  return <svg className="landscape" aria-hidden="true" viewBox="0 0 1050 220" preserveAspectRatio="none">
    <defs>
      <linearGradient id="sky" x2="0.17" y2="1">
        <stop stopColor="#99d2cb"/><stop offset=".48" stopColor="#dfecce"/><stop offset=".68" stopColor="#ffe7b1"/>
      </linearGradient>
      <linearGradient id="water" x2=".2" y2="1">
        <stop stopColor="#f6e8b7"/><stop offset=".5" stopColor="#9ed8c4"/><stop offset="1" stopColor="#58a59f"/>
      </linearGradient>
      <linearGradient id="mist">
        <stop stopColor="#e0f1e9"/><stop offset=".21" stopColor="#e0f1e9" stopOpacity=".98"/>
        <stop offset=".38" stopColor="#e0f1e9" stopOpacity=".74"/><stop offset=".65" stopColor="#e0f1e9" stopOpacity="0"/>
      </linearGradient>
      <radialGradient id="haze">
        <stop stopColor="#ffe29a" stopOpacity=".95"/><stop offset="1" stopColor="#ffeabb" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="range" x2="0" y2="1">
        <stop stopColor="#509c95"/><stop offset="1" stopColor="#a4d2b4"/>
      </linearGradient>
      <path id="fir" d="M0 1h-1.8l-.3-11-15 3 6-5-9 2 7-7-5 1 9-11-7 2 7-8-9 2 10-12-6 2 8-11-6 2 6-8-5 1 8-14-5 3 5-11-3 1 4-10-1 1 3-14 4 17-2-2 5 12-3-2 5 13-4-2 8 13-6-3 6 10-6-2 9 12-6-2 8 12-7-3 9 12-6-3 9 11-5-1 6 6-9-2 6 6-15-3L2 1z"/>
      <path id="bird" d="M0 0Q6 0 10 5Q13 -2 22 -3Q14 0 11 8L9 8Q5 2 0 0Z"/>
      <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".64" numOctaves="3" stitchTiles="stitch"/></filter>
    </defs>
    <path fill="url(#sky)" d="M0 0h1050v220H0z"/>
    <ellipse fill="url(#haze)" cx="743" cy="101" rx="220" ry="139"/>
    <ellipse ref={sun} cx="739" cy="78" rx="38" ry="38" fill="#fff7cc"/>
    <g fill="#fffadd" opacity=".6">
      <path d="M417 68q30-3 49-2 18-11 48-6 12-3 17-3 16 1 21 6l34 2-38 2zm355-26q23-3 51-3 8-5 28-4 11-4 24-2l20 5 38 2-79 2z"/>
      <path d="M669 86l56-2 19 2zm-117-6 65-3 39 3zm305-61 84-2 13 2z"/>
    </g>
    <path fill="#a5c9b5" d="M308 128L457 80l35 7 15-4 55 20 30-6 27 6 49-15 44 17 28-4 29 7 53-19 58-11 70 36 100-26v79H308z"/>
    <path fill="#86bbac" d="M494 158l99-35 27 3 33-8 41 4 38-13 43-2 42-17 27 3 48-19 41 5 76-41 41-9v123z"/>
    <path fill="url(#range)" d="M758 135q49-25 86-29l47-17q40-12 80-31l32-7 47-16v117z"/>
    <path fill="url(#range)" d="M185 73l155-41 74 23 62 25 32 4 32 14 46 5 90 30 76 11H250z"/>
    <path fill="#458e84" d="M328 84q69-5 106 9 15-4 34-1 44 20 71 20t51 11l92 23H328z"/>
    {grove(350,646,t=>86+54*t,t=>19-15*t,'#458e84',165,26)}
    <path fill="#37847d" d="M688 148q74-5 105-19l32-6 44-7 90-26 91-12v80z"/>
    {grove(738,1048,t=>145-67*t,t=>5+24*t,'#37847d',177,104)}
    <path fill="url(#water)" d="M242 142h808v78H242z"/>
    <g fill="#fff3c7" opacity=".78">
      <path d="M687 145h81l-31 3h-28zm15 8 57-2 10 2zm-32 5h62l-45 2zm44 4h46l-8 2zm-10 5-19 2h56zm-26 9 58-2-10 2zm33 8 46-2-9 2zm-42 7 28-2 55 2zm25 8h44l-28 2zm1 10 23-2 23 2z"/>
    </g>
    <path fill="#2d756e" d="M226 71q118 3 227 40 29 11 59 15l44 13 57 9 35 3-74 4H226z"/>
    {grove(389,607,t=>94+56*t,t=>34-30*t,'#2d756e',111,312)}
    <path fill="#1b655f" d="M840 149l71-24 52-30 87-26v95z"/>
    {grove(841,1054,t=>151-72*t,t=>14+43*t,'#1b655f',78,21)}
    <path fill="#175750" d="M770 162q28-10 53-9l68-18 87-1 72-17v103H752l76-21 36-3 32-14 32-4-18-7-88-4z"/>
    {grove(880,1050,t=>140-17*t,t=>55+43*t,'#175750',37,71)}
    {grove(797,844,t=>160-9*t,t=>25+15*t,'#175750',12,15)}
    <g transform="translate(834 116)">
      <path d="M23 3v-9h5V6" fill="#794938"/>
      <path d="M26-7q-1-11-15-11Q-3-19-8-33" fill="none" stroke="#f9f5dd" strokeWidth="2.5" strokeLinecap="round" opacity=".55"/>
      <path d="M-2 33V15L11 1h29l9 15v17z" fill="#904e34"/>
      <path d="M-2 33V15L11 0l12 15v18z" fill="#f2b359"/>
      <path d="M11-2h29l13 18H23z" fill="#dd6536"/>
      <path d="M-6 16 11-3l15 19h-4L11 2-2 16z" fill="#6a372b"/>
      <path d="M5 33V19h9v14" fill="#83462c"/>
      <path fill="#ffdb7c" d="M27 20h6v7h-6zm11 0h6v7h-6zM9 10h4v4H9z"/>
    </g>
    <path fill="#448466" d="M790 160q32-11 73-12l60 4 43 13-101-2z"/>
    <path fill="#124f4c" d="M763 220q84-26 134-35l41-19q13-15 45-25l67-25v104z"/>
    <g fill="#104944">
      <use href="#fir" transform="translate(986 158) scale(1.42)"/>
      <use href="#fir" transform="translate(950 169) scale(1.02)"/>
      <use href="#fir" transform="translate(917 167) scale(.78)"/>
      <use href="#fir" transform="translate(1026 159) scale(1.86)"/>
    </g>
    {grove(826,1050,t=>223-60*t,t=>13+60*t,'#103f3e',39,27)}
    <path fill="#286c62" d="M290 125q102 3 175 30 51 20 110 28l-70 7 26 12 96 18H290z"/>
    {grove(354,556,t=>145+40*t,t=>72-58*t,'#286c62',68,21)}
    <g fill="#1e564e">
      <use href="#fir" transform="translate(451 218) scale(1.41)"/>
      <use href="#fir" transform="translate(481 211) scale(.96)"/>
      <use href="#fir" transform="translate(394 208) scale(1.74)"/>
    </g>
    <path fill="#164f49" d="M205 136q196 6 220 38l72 23 110 23H210z"/>
    <path d="M527 163h76m-43 10h108m110 2h38m-287 23h44m35 12h44m-17-17h37m-93-13h43m161 6h45" stroke="#e3efcf" opacity=".6" strokeWidth="1.5"/>
    <path fill="url(#mist)" d="M0 0h1050v220H0z"/>
    <g fill="#315f59">
      <use href="#bird" transform="translate(563 49) rotate(-9) scale(.71)"/>
      <use href="#bird" transform="translate(603 55) rotate(13) scale(.88)"/>
      <use href="#bird" transform="translate(635 33) rotate(-12) scale(.61)"/>
      <use href="#bird" transform="translate(546 71) rotate(8) scale(.46)"/>
    </g>
    <path fill="#fff" filter="url(#paper)" opacity=".08" d="M0 0h1050v220H0z" style={{mixBlendMode:'multiply'}}/>
  </svg>
}
