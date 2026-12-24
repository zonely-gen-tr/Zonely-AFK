function panelHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AFK Bot Dashboard</title>
  <style>
    :root{color-scheme:dark;--bg:#0b0b0f;--panel:#15151b;--line:#262633;--text:#eeeeff;--muted:#9090a5;--accent:#8b5cf6;--green:#10b981;--red:#ef4444;--yellow:#f59e0b}
    *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:Arial,sans-serif;font-size:14px}
    .wrap{max-width:1220px;margin:0 auto;padding:22px}.top{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:18px}
    h1{font-size:22px;margin:0}.muted{color:var(--muted)}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
    .card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px}.stat{font-size:28px;font-weight:800;margin-top:10px}
    .layout{display:grid;grid-template-columns:340px 1fr;gap:14px}.bot{display:flex;justify-content:space-between;gap:10px;align-items:center;border:1px solid var(--line);background:#101016;border-radius:7px;padding:11px;margin-bottom:8px;cursor:pointer}
    .bot.active{border-color:var(--accent);background:#181226}.name{font-weight:700}.badge{display:inline-block;padding:3px 7px;border-radius:999px;background:#252536;color:var(--muted);font-size:12px}
    .online{color:var(--green)}.offline{color:var(--red)}button,input,select{border:1px solid var(--line);background:#101016;color:var(--text);border-radius:6px;padding:10px}
    button{cursor:pointer}.btn{background:var(--accent);border-color:var(--accent);font-weight:700}.danger{background:#3a1018;border-color:#5e1b28}.ok{background:#0e3b2d;border-color:#17684f}
    .toolbar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}.tabs{display:flex;gap:8px;margin:12px 0}.tab{background:#101016}.tab.active{background:var(--accent)}
    .pane{display:none}.pane.active{display:block}.terminal{height:360px;overflow:auto;background:#050507;border:1px solid var(--line);border-radius:7px;padding:10px;font-family:Consolas,monospace;font-size:12px;line-height:1.55}
    .log-chat{color:#d7d7ff}.log-outgoing{color:#9ef0bd}.log-error{color:#ff8e8e}.log-system{color:#ffd88a}.row{display:flex;gap:8px}.row input{flex:1}
    .inv{display:grid;grid-template-columns:repeat(9,40px);gap:5px}.slot{height:40px;border:1px solid var(--line);background:#0a0a0d;border-radius:5px;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--muted)}
    iframe{width:100%;height:520px;border:1px solid var(--line);border-radius:7px;background:#050507}.login{max-width:380px;margin:14vh auto}
    @media(max-width:900px){.grid,.layout{grid-template-columns:1fr}.wrap{padding:14px}}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div><h1>AFK Bot Dashboard</h1><div class="muted">Monitor bot sessions and run commands</div></div>
      <button onclick="logout()">Sign out</button>
    </div>
    <div class="grid">
      <div class="card"><div class="muted">Total bots</div><div class="stat" id="statTotal">0</div></div>
      <div class="card"><div class="muted">Aktif Bot</div><div class="stat online" id="statOnline">0</div></div>
      <div class="card"><div class="muted">RAM</div><div class="stat" id="statRam">-</div></div>
      <div class="card"><div class="muted">Service</div><div class="stat" id="statService">-</div></div>
    </div>
    <div class="layout">
      <div class="card"><div class="top"><b>Bots</b><button class="btn" onclick="refresh()">Refresh</button></div><div id="botList"></div></div>
      <div class="card">
        <div id="empty" class="muted">Choose a bot.</div>
        <div id="detail" style="display:none">
          <div class="top"><div><div class="name" id="botTitle"></div><div class="muted" id="botMeta"></div></div><span class="badge" id="botStatus"></span></div>
          <div class="toolbar">
            <button class="ok" onclick="act('start')">Start</button><button onclick="act('restart')">Restart</button><button class="danger" onclick="act('stop')">Stop</button>
            <button onclick="quick('home')">/home</button><button onclick="quick('sethome')">/sethome</button><button onclick="quick('spawn')">/spawn</button>
            <input id="tpaTarget" placeholder="Player"><button onclick="quick('tpa')">/tpa</button>
          </div>
          <div class="tabs"><button class="tab active" onclick="tab('terminal',this)">Terminal</button><button class="tab" onclick="tab('inventory',this);loadInventory()">Inventory</button><button class="tab" onclick="tab('viewer',this);startViewer()">Viewer</button></div>
          <div id="pane-terminal" class="pane active">
            <div class="terminal" id="terminal"></div>
            <div class="row" style="margin-top:8px"><input id="chatInput" placeholder="Message or /command"><button class="btn" onclick="sendChat()">Send</button></div>
          </div>
          <div id="pane-inventory" class="pane"><div class="inv" id="inventory"></div></div>
          <div id="pane-viewer" class="pane"><div id="viewerHint" class="muted">Opening the viewer...</div><iframe id="viewerFrame"></iframe></div>
        </div>
      </div>
    </div>
  </div>
  <script>
    let bots=[], selected=null, ws=null;
    function api(path, opts){return fetch('/panel/api'+path, Object.assign({headers:{'Content-Type':'application/json'}},opts||{})).then(r=>r.json())}
    function esc(s){return String(s||'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]))}
    function render(){
      document.getElementById('statTotal').textContent=bots.length;
      document.getElementById('statOnline').textContent=bots.filter(b=>b.online).length;
      document.getElementById('botList').innerHTML=bots.map(b=>'<div class="bot '+(selected&&selected.id===b.id?'active':'')+'" onclick="selectBot(\\''+b.id+'\\')"><div><div class="name">'+esc(b.username)+'</div><div class="muted">'+esc(b.host)+':'+esc(b.port)+'</div></div><span class="'+(b.online?'online':'offline')+'">'+(b.online?'Online':'Offline')+'</span></div>').join('')||'<div class="muted">No bots yet.</div>';
      if(selected){selected=bots.find(b=>b.id===selected.id)||selected;document.getElementById('empty').style.display='none';document.getElementById('detail').style.display='block';document.getElementById('botTitle').textContent=selected.username;document.getElementById('botMeta').textContent=selected.host+':'+selected.port+' / '+selected.version;document.getElementById('botStatus').textContent=selected.status;renderLogs();}
    }
    function renderLogs(){let el=document.getElementById('terminal');el.innerHTML=(selected.logs||[]).map(l=>'<div class="log-'+esc(l.type)+'">['+esc(l.type)+'] '+esc(l.message)+'</div>').join('');el.scrollTop=el.scrollHeight}
    function selectBot(id){selected=bots.find(b=>b.id===id);render()}
    function refresh(){api('/bots').then(j=>{bots=j.data||[];render()});fetch('/health').then(r=>r.json()).then(h=>{document.getElementById('statRam').textContent=Math.round((h.memory.rss||0)/1024/1024)+' MB';document.getElementById('statService').textContent=h.status||'-'}).catch(()=>{})}
    function act(a){if(!selected)return;api('/bots/'+selected.id+'/'+a,{method:'POST'}).then(refresh)}
    function sendChat(){if(!selected)return;let v=document.getElementById('chatInput').value;document.getElementById('chatInput').value='';api('/bots/'+selected.id+'/chat',{method:'POST',body:JSON.stringify({message:v})}).then(refresh)}
    function quick(a){let body={};if(a==='tpa')body.target=document.getElementById('tpaTarget').value;api('/bots/'+selected.id+'/action/'+a,{method:'POST',body:JSON.stringify(body)}).then(refresh)}
    function loadInventory(){if(!selected)return;api('/bots/'+selected.id+'/inventory').then(j=>{let slots=(j.data&&j.data.slots)||[];document.getElementById('inventory').innerHTML=slots.slice(0,54).map(i=>'<div class="slot" title="'+esc(i?i.displayName:'')+'">'+(i?esc(i.count+' '+i.name).slice(0,6):'')+'</div>').join('')})}
    function startViewer(){if(!selected)return;api('/bots/'+selected.id+'/viewer/start',{method:'POST'}).then(j=>{if(j.status==='success'){document.getElementById('viewerHint').textContent=j.data.url;document.getElementById('viewerFrame').src=j.data.url}else{document.getElementById('viewerHint').textContent=j.message||'Could not open the viewer.'}})}
    function tab(name,btn){document.querySelectorAll('.pane').forEach(p=>p.classList.remove('active'));document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));document.getElementById('pane-'+name).classList.add('active');btn.classList.add('active')}
    function logout(){fetch('/panel/logout',{method:'POST'}).then(()=>location.reload())}
    function socket(){let proto=location.protocol==='https:'?'wss':'ws';ws=new WebSocket(proto+'://'+location.host+'/panel/ws');ws.onmessage=e=>{let p=JSON.parse(e.data);if(p.event==='snapshot'){bots=p.data||[];render();return}refresh()};ws.onclose=()=>setTimeout(socket,2000)}
    refresh();socket();
  </script>
</body></html>`;
}

function loginHtml(error = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AFK sign-in</title><style>body{margin:0;background:#0b0b0f;color:#eee;font-family:Arial}.login{max-width:380px;margin:14vh auto;background:#15151b;border:1px solid #262633;border-radius:8px;padding:22px}input,button{width:100%;padding:12px;margin-top:10px;border-radius:6px;border:1px solid #262633;background:#101016;color:#eee}button{background:#8b5cf6;font-weight:700}.err{color:#ff8e8e}</style></head><body><form class="login" method="post" action="/panel/login"><h2>AFK Dashboard</h2><p>Sign in to manage your bots.</p>${error ? '<p class="err">' + error + '</p>' : ''}<input name="username" placeholder="Username" autocomplete="username"><input name="password" type="password" placeholder="Password" autocomplete="current-password"><button>Sign in</button></form></body></html>`;
}

module.exports = { panelHtml, loginHtml };
