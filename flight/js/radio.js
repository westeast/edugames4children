const channels = ['throttle', 'roll', 'pitch', 'yaw'];
const names = ['油门', '横滚', '俯仰', '偏航'];
const steps = [
  '油门拉到最低，其他轴松手回中。',
  '把油门推到最高，保持位置并记录。',
  '油门归零，只向左打满横滚并保持。',
  '松开横滚，只向后拉满俯仰杆（抬头）并保持。',
  '松开俯仰，只向左打满偏航并保持。',
  '两个摇杆慢慢绕大圈，扫过全部行程。最后油门归零，其他轴回中。'
];
const key = pad => 'virtual-flight:radio:1:' + JSON.stringify([pad.id, pad.axes.length, pad.buttons.length]);
const clamp = v => Math.max(0, Math.min(1, v));

function valid(profile, pad) {
  const axes = profile?.axes;
  return Array.isArray(axes) && axes.length === 4 &&
    new Set(axes.map(a => a.index)).size === 4 &&
    axes.every(({index, center, sign, low, high}, i) =>
      Number.isFinite(pad.axes[index]) && Math.abs(sign) === 1 &&
      [center, low, high].every(Number.isFinite) &&
      (sign === 1 ? high - center : center - low) > 0.25 &&
      (!i || Math.min(high - center, center - low) > 0.25));
}

function convert(pad, profile, dead) {
  const input = {};
  profile.axes.forEach(({index, center, sign, low, high}, i) => {
    const delta = pad.axes[index] - center;
    const span = delta > 0 ? high - center : center - low;
    const value = span > 0 ? sign * delta / span : 0;
    input[channels[i]] = i === 0 ? clamp(value) :
      Math.sign(value) * clamp((Math.abs(value) - dead) / (1 - dead));
  });
  return input;
}

export function createRadio(onLost = () => {}) {
  document.body.insertAdjacentHTML('beforeend', `
<dialog id="radio" aria-labelledby="radioTitle">
  <form method="dialog"><button aria-label="关闭">关闭</button></form>
  <h2 id="radioTitle">USB 遥控器</h2>
  <p>用支持数据传输的 USB 线将遥控器接到 Mac，选择 USB Joystick。若系统询问是否允许配件连接，请选择“允许”。</p>
  <p id="radioStatus"></p>
  <select id="radioDevice" aria-label="选择控制器"></select>
  <div id="radioAxes"></div>
  <p id="radioHint"></p>
  <label>回中死区 <input type="range" id="radioDead" min="0" max="15" value="4"> <output id="radioPercent"></output></label>
  <footer>
    <button id="radioLearn">开始校准</button>
    <button id="radioUse">启用遥控器</button>
    <button id="radioOff">切换到键盘</button>
  </footer>
  <a href="./controller-check.html" target="_blank" rel="noopener">打开原始通道检测页 ↗</a>
</dialog>
<div id="radioNotice" hidden role="status"></div>
  `);
  const $ = id => document.getElementById(id);
  const dialog = $('radio'), select = $('radioDevice'), hint = $('radioHint');
  const learn = $('radioLearn'), use = $('radioUse'), dead = $('radioDead');
  const notice = $('radioNotice');
  let active, selected, profile, draft, timer, message = '', target = 0;
  let lost = false;
  function devices() {
    if (!window.isSecureContext || typeof navigator.getGamepads !== 'function') return [];
    try {
      return Array.from(navigator.getGamepads()).filter(pad => pad && pad.connected !== false);
    } catch {
      return [];
    }
  }

  function show(text = '') {
    notice.hidden = !text;
    notice.textContent = text;
  }

  function setMode(value) {
    active = value;
    lost = false;
    show();
    document.querySelectorAll('.radio-open').forEach(b => {
      b.textContent = active ? 'USB · 已启用' : 'USB 遥控器';
    });
  }

  function disconnect() {
    if (!active || lost) return;
    lost = true;
    show();
    document.querySelectorAll('.radio-open').forEach(b => b.textContent = 'USB · 已断开');
    onLost();
  }
  window.addEventListener('gamepaddisconnected', e => {
    if (active?.index === e.gamepad.index) disconnect();
  });

  function choose(pad) {
    selected = pad;
    draft = profile = null;
    message = '';
    if (!pad) return;
    try {
      const saved = JSON.parse(localStorage.getItem(key(pad)));
      if (valid(saved, pad)) profile = saved;
    } catch { /* Private browsing may block storage. */ }
    dead.value = profile?.dead ?? 4;
  }

  function sample(pad) {
    for (const axis of draft.axes) {
      axis.low = Math.min(axis.low, pad.axes[axis.index]);
      axis.high = Math.max(axis.high, pad.axes[axis.index]);
    }
  }

  function refresh() {
    const pads = devices();
    const pad = pads.find(p => p.index === selected?.index && key(p) === key(selected)) || pads[0];
    if (pad?.index !== selected?.index || (pad && key(pad) !== key(selected))) choose(pad);
    selected = pad;
    const options = pads.map(p => [p.index, p.id]);
    const signature = JSON.stringify(options);
    if (select.dataset.list !== signature) {
      select.dataset.list = signature;
      select.replaceChildren(...options.map(([index,id]) => new Option('#' + index + ' ' + id, index)));
    }
    if (pad) select.value = pad.index;
    select.hidden = !pad;
    learn.disabled = !pad || pad.axes.length < 4;
    use.disabled = !profile || !!draft;
    $('radioPercent').textContent = dead.value + '%';
    $('radioStatus').textContent = pad ? pad.axes.length + ' 个轴 · ' + pad.buttons.length + ' 个按钮' :
      '请开机，接入 USB 数据线，选 USB Joystick，然后拨动摇杆或按下按钮。';
    if (draft) sample(pad);
    const step = draft?.center ? draft.axes.length : -1;
    learn.textContent = !draft ? '开始校准' : step === 4 ? '完成校准' : '记录位置';
    hint.textContent = (message ? message + ' ' : '') + (draft ?
      (step + 2) + '/6 · ' + steps[step + 1] :
      !pad ? '请使用 HTTPS 或 localhost，在桌面 Chrome 或 Edge 中打开。' :
      learn.disabled ? '至少需要四个独立模拟轴。' :
      profile ? '检查四轴方向，正值代表油门增加、左滚、抬头、左偏航。' : '先校准四轴，校准后再启用。');
    const axes = $('radioAxes');
    const values = profile && !draft ? convert(pad, profile, dead.value / 100) : null;
    const rows = values ? channels.map((c,i) => [names[i] + ' A' + profile.axes[i].index, values[c], i === 0 ? 0 : -1]) :
      Array.from(pad?.axes || [], (v,i) => ['A' + i, v, -1]);
    if (axes.children.length !== rows.length) {
      axes.replaceChildren(...rows.map(() => {
        const row = document.createElement('div');
        row.innerHTML = '<span></span><meter max="1"></meter><output></output>';
        return row;
      }));
    }
    rows.forEach(([label,v,min],i) => {
      const [name,bar,num] = axes.children[i].children;
      name.textContent = label;
      bar.min = min;
      bar.value = v;
      num.textContent = Math.round(v * 100) + '%';
    });
  }

  learn.onclick = () => {
    refresh();
    if (learn.disabled) return;
    message = '';
    if (!draft) draft = {axes: []};
    else if (!draft.center) draft.center = Array.from(selected.axes);
    else if (draft.axes.length < 4) {
      const candidates = Array.from(selected.axes, (v,index) => ({
        index, delta: v - draft.center[index]
      })).filter(c => !draft.axes.some(a => a.index === c.index))
        .sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta));
      const {index, delta} = candidates[0];
      if (Math.abs(delta) < 0.35 || Math.abs(candidates[1]?.delta || 0) > Math.abs(delta) * 0.65) {
        message = '未识别到单独动作，请重试。';
      } else {
        const center = draft.center[index];
        draft.axes.push({index, center, sign: Math.sign(delta), low:center, high:center});
      }
    } else if (!valid(draft, selected)) {
      message = '行程不足，请向各方向打满。';
    } else {
      profile = draft;
      draft = null;
      message = '校准完成，点击启用保存。';
    }
    refresh();
  };

  select.onchange = () => { choose(devices().find(p => p.index === Number(select.value))); refresh(); };
  use.onclick = () => {
    refresh();
    if (use.disabled) return;
    profile.dead = Number(dead.value);
    try { localStorage.setItem(key(selected), JSON.stringify(profile)); }
    catch { alert('浏览器无法保存配置，本次仍可使用。'); }
    setMode({index:selected.index, key:key(selected), profile});
    dialog.close();
  };
  $('radioOff').onclick = () => { setMode(null); dialog.close(); };
  function open() {
    if (dialog.open) return;
    choose(devices().find(pad => pad.index === active?.index && key(pad) === active.key));
    refresh();
    dialog.showModal();
    clearInterval(timer);
    timer = setInterval(refresh, 50);
  }

  document.querySelectorAll('.radio-open').forEach(button => button.addEventListener('click', open));
  for (const eventName of ['keydown', 'keyup', 'keypress']) {
    dialog.addEventListener(eventName, event => event.stopPropagation());
  }
  dialog.addEventListener('close', () => {
    if (!dialog.open) clearInterval(timer);
  });

  function current() {
    return devices().find(p => p.index === active.index && key(p) === active.key && valid(active.profile,p));
  }
  return {
    open,
    enabled() { return Boolean(active); },
    reset() { target = 0; show(); },
    clearNotice() { show(); },
    canTakeoff() { return !active || (!lost && target === null); },
    match(v) { target = v; },
    ready() {
      if (active && !current()) disconnect();
      return !lost;
    },
    read(auto) {
      if (!active) return null;
      const pad = current();
      if (!pad || lost) {
        disconnect();
        return null;
      }
      const input = convert(pad, active.profile, active.profile.dead / 100);
      if (auto) {
        target = 1;
        input.throttle = 1;
        show('自动起飞中 · 请将油门推到最高');
      } else if (target !== null) {
        if (Math.abs(input.throttle - target) <= 0.05) {
          target = null;
          show();
        } else {
          show('油门保持 ' + Math.round(target*100) + '% · 请将实体油门调至该位置（当前 ' +
            Math.round(input.throttle*100) + '%）');
          input.throttle = target;
        }
      }
      return input;
    }
  };
}
