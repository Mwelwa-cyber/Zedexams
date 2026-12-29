// Temporary: the built page says in the log when its opening screen shows and goes.
import { appendFileSync } from 'node:fs'
appendFileSync('dist/zx-splash.js', `
;(function(){var s=document.getElementById('zx-splash');if(!s||s.hidden)return;var say=function(w){console.log('ZXT '+w+' '+Date.now()+' '+Math.round(performance.now()))};say('shown');requestAnimationFrame(function(){say('frame')});
var sn=window.ZedSplash.uncover;if(sn)window.ZedSplash.uncover=function(t){say('seen '+(Date.now()-t)+'ms-ago');return sn(t)};
var h=window.ZedSplash.hide;window.ZedSplash.hide=function(){say('ready');return h()};
new MutationObserver(function(){if(!document.getElementById('zx-splash')){say('gone')}}).observe(document.body,{childList:true});
try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(e.duration>150)console.log('ZXT busy from '+Math.round(e.startTime)+' for '+Math.round(e.duration))})}).observe({type:'longtask',buffered:true})}catch(e){}
})();
`)
