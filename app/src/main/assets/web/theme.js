/* The application's appearance is independent of daylight at a weather station. */
(() => {
    'use strict';
    const key='meteo74.theme';
    const root=document.documentElement;
    const bar=document.querySelector('meta[name="theme-color"]');
    const choices=document.querySelectorAll('input[name="app-theme"]');
    const system=window.matchMedia('(prefers-color-scheme: dark)');
    const native=window.Meteo74Appearance;
    let preference='system';
    const valid=value=>['light','dark','system'].includes(value);
    function apply(dark){
        root.dataset.theme=dark?'dark':'light';
        if(bar)bar.content=dark?'#0E1B29':'#F2F6FB';
    }
    function sync(){
        apply(preference==='dark'||(preference==='system'&&system.matches));
        // A WebView hosted in a light Android activity can report light even
        // when the phone is in dark mode. The host supplies the phone's setting.
        native?.postMessage(preference);
    }
    if(native)native.onmessage=event=>{
        if(preference==='system'&&(event.data==='dark'||event.data==='light'))apply(event.data==='dark');
    };
    try{
        const saved=JSON.parse(localStorage.getItem(key));
        if(valid(saved))preference=saved;
    }catch{ /* Corrupt or unavailable storage falls back to the phone. */ }
    choices.forEach(input=>{
        input.checked=input.value===preference;
        input.addEventListener('change',()=>{
            if(!input.checked||!valid(input.value))return;
            preference=input.value;
            try{localStorage.setItem(key,JSON.stringify(preference));}catch{ /* Keep the choice for this session. */ }
            sync();
        });
    });
    sync();
    function follow(){
        if(preference!=='system')return;
        // Keep the current colors while the native reply is in flight.
        if(native)native.postMessage('system');
        else apply(system.matches);
    }
    if(system.addEventListener)system.addEventListener('change',follow);
    else system.addListener(follow);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)follow();});
})();
