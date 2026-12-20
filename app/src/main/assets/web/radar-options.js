/* Playback owns the settings and persistence. Read the actual range value
   each time the sheet opens, after the player has restored the last choice. */
(()=>{
    'use strict';
    const panel=document.getElementById('radar-panel');
    const toggle=document.getElementById('radar-settings');
    const input=document.getElementById('radar-opacity');
    const output=document.getElementById('radar-opacity-value');
    function showOpacity(){
        output.value=input.value+' %';
        input.setAttribute('aria-valuetext',output.value);
    }
    input.addEventListener('input',showOpacity);
    toggle.addEventListener('click',()=>{
        if(panel.open)return;
        showOpacity();
        panel.showModal();
        toggle.setAttribute('aria-expanded','true');
    });
    panel.addEventListener('close',()=>toggle.setAttribute('aria-expanded','false'));
})();
