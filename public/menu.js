// Barcha sahifalar uchun umumiy menyu
(() => {
  const box = document.createElement('div');
  box.innerHTML = `<style>
#mbtn{position:fixed;right:12px;bottom:12px;z-index:50;box-shadow:0 4px 16px #0008}
#mpanel{position:fixed;inset:0;z-index:60;background:#070b1ff2;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:20px;overflow:auto}
#mpanel .btn{width:min(100%,360px);margin:0 auto;text-align:center;color:inherit;text-decoration:none;display:block}
body{padding-bottom:64px}</style>
<button class="btn" id="mbtn" type="button">☰ Menyu</button>
<div id="mpanel" hidden>
<button class="btn" data-go="/">🏠 Bosh sahifa / O‘yinga kirish</button>
<a class="btn" href="host.html">🎤 Boshlovchi: Shaxsiy o‘yin</a>
<a class="btn" href="breyn-host.html">🎤 Boshlovchi: Breyn-ring</a>
<button class="btn gold" id="mclose" type="button">✕ Yopish</button></div>`;
  document.body.appendChild(box);
  const panel = box.querySelector('#mpanel');
  box.querySelector('#mbtn').onclick = () => panel.hidden = false;
  box.querySelector('#mclose').onclick = () => panel.hidden = true;
  // O'yinchi sahifasida "Bosh sahifa" o'yindan chiqaradi
  box.querySelector('[data-go]').onclick = () => { panel.hidden = true; window.leaveHook ? window.leaveHook() : location.href = '/'; };
})();
