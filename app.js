// ★ここに質問者用GAS（プロジェクト①）のウェブアプリURLを貼り付けてください
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbxW1kZ5S7x9n5jetH30cj4ZpjMy98WFOqbim_X8AV3wLhhvm1k7w30i8dxR7VaUzJA/exec';

let currentId = null;
let currentPassword = null;

// 画面の切り替え
function show(id) {
  document.querySelectorAll('main section')
    .forEach(s => s.classList.add('hidden'));
  document.getElementById(id).classList.remove('hidden');
}

// ダークモードの切り替え
function toggleTheme() {
  document.body.classList.toggle('dark');
  localStorage.setItem(
    'contactTheme',
    document.body.classList.contains('dark') ? 'dark' : 'light'
  );
}

// 初期テーマの復元
if (localStorage.getItem('contactTheme') === 'dark') {
  document.body.classList.add('dark');
}

// HTMLエスケープ処理（XSS対策）
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, function(c) {
    if (c === '&') return '&amp;';
    if (c === '<') return '&lt;';
    if (c === '>') return '&gt;';
    if (c === '"') return '&quot;';
    return '&#039;';
  });
}

// 通信に失敗したときの案内文（ブラウザの英語のエラーは、そのまま画面に出さない）
const NETWORK_ERROR_MESSAGE = '通信できませんでした。インターネットの接続を確認し、時間をおいてもう一度お試しください。';
const RESPONSE_ERROR_MESSAGE = '受付側から正しい返事が届きませんでした。時間をおいてもう一度お試しください。';

// GASと通信する共通関数
async function callGas(payload) {
  let response;
  try {
    response = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.error(err); // 調査用に、元のエラーは開発者ツールに残す
    throw new Error(NETWORK_ERROR_MESSAGE);
  }

  let data;
  try {
    data = await response.json();
  } catch (err) {
    console.error(err);
    throw new Error(RESPONSE_ERROR_MESSAGE);
  }
  if (!data) {
    throw new Error(RESPONSE_ERROR_MESSAGE);
  }

  // 受付側（GAS）が返したエラー文は、そのまま表示する
  if (data.status === 'error') {
    throw new Error(data.message || RESPONSE_ERROR_MESSAGE);
  }
  return data;
}

// 画像の上限設定（送信の失敗を防ぐため）
const MAX_IMAGES = 4;                 // 添付できる枚数
const MAX_RAW_BYTES = 20 * 1024 * 1024; // 元の画像1枚あたりの上限（20MB）
const MAX_EDGE = 1600;                // 縮小後の長辺（px）
const MAX_SENT_BYTES = 1.5 * 1024 * 1024; // 縮小後の画像1枚あたりの上限（約1.5MB）
const IMAGE_HINT = '画像は' + MAX_IMAGES + '枚まで選択できます。大きい画像は自動で縮小して送信します。';

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('「' + file.name + '」を画像として読み込めませんでした。'));
    };
    img.src = url;
  });
}

// 画像を縮小してJPEGに変換する
async function compressImage(file) {
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('「' + file.name + '」は大きすぎます（20MBまで）。');
  }
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // 透過PNGが黒くならないように白で塗る
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.8, 0.6, 0.4]) {
    const base64Data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (base64Data.length * 0.75 <= MAX_SENT_BYTES) {
      return {
        name: file.name.replace(/\.[^.]+$/, '') + '.jpg',
        type: 'image/jpeg',
        data: base64Data
      };
    }
  }
  throw new Error('「' + file.name + '」は縮小しても大きすぎます。別の画像にしてください。');
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64Data = reader.result.split(',').pop();
      resolve({
        name: file.name,
        type: file.type,
        data: base64Data
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// 画像の同意チェック欄の表示を切り替える（切り替えるたびにチェックは外す）
function resetImageConsent(hasImages) {
  document.getElementById('imageConsent').checked = false;
  document.getElementById('imageConsentBox').classList.toggle('hidden', !hasImages);
}

// スクリーンショット欄の見出しに、選択中の枚数を出す（閉じていても分かるように）
function updateImageCount(count) {
  document.getElementById('imageCount').textContent = count ? '・' + count + '枚選択中' : '';
}

// 種別が「不具合報告」かどうか
function isBugReport() {
  return document.getElementById('category').value === '不具合報告';
}

// 発生環境の欄と対象ツールの案内は、「不具合報告」のときだけ出す
function updateBugFields() {
  document.getElementById('envBox').classList.toggle('hidden', !isBugReport());
  document.getElementById('toolHint').classList.toggle('hidden', !isBugReport());
}

// 種別で「不具合報告」を選んだら、スクリーンショット欄も開く
// 「不具合報告」からほかの種別に変えたら閉じる（画像を選んでいるときは、見落とさないよう開いたまま）
document.getElementById('category').addEventListener('change', () => {
  const wasBugReport = !document.getElementById('envBox').classList.contains('hidden');
  updateBugFields();
  if (isBugReport()) {
    document.getElementById('imageDetails').open = true;
  } else if (wasBugReport && document.getElementById('images').files.length === 0) {
    document.getElementById('imageDetails').open = false;
  }
});
// 再読み込みや「戻る」で、ブラウザが前の選択を復元したときのため
window.addEventListener('pageshow', updateBugFields);

// 発生環境の選択を外す
document.getElementById('envClear').addEventListener('click', () => {
  document.querySelectorAll('#envBox input').forEach(r => { r.checked = false; });
});

// 選んだ発生環境を、お問い合わせ内容の最後に書き足す（GAS側の項目は増やさない）
function detailWithEnv() {
  const detail = document.getElementById('detail').value;
  if (!isBugReport()) return detail;
  const os = document.querySelector('input[name="envOs"]:checked');
  const browser = document.querySelector('input[name="envBrowser"]:checked');
  const lines = [];
  if (os) lines.push('OS：' + os.value);
  if (browser) lines.push('ブラウザ：' + browser.value);
  return lines.length ? detail + '\n\n【発生環境】\n' + lines.join('\n') : detail;
}

// 画像選択時の枚数表示と、同意チェック欄の表示
document.getElementById('images').addEventListener('change', e => {
  const files = Array.from(e.target.files);
  resetImageConsent(files.length > 0 && files.length <= MAX_IMAGES);
  if (files.length > MAX_IMAGES) {
    alert('画像は' + MAX_IMAGES + '枚までです。選び直してください。');
    e.target.value = '';
    updateImageCount(0);
    document.getElementById('fileName').textContent = IMAGE_HINT;
    return;
  }
  updateImageCount(files.length);
  document.getElementById('fileName').textContent =
    files.length
      ? files.length + '枚の画像が選択されています。'
      : IMAGE_HINT;
});

// 新規お問い合わせの送信処理
document.getElementById('contactForm').addEventListener('submit', async e => {
  e.preventDefault();

  // 画像があるときは、同意チェックがなければ送信しない（入力内容はそのまま残る）
  const consent = document.getElementById('imageConsent');
  if (document.getElementById('images').files.length > 0 && !consent.checked) {
    document.getElementById('imageDetails').open = true;
    updateImageCount(document.getElementById('images').files.length);
    document.getElementById('imageConsentBox').classList.remove('hidden');
    alert('画像を添付する場合は、画像についての確認にチェックを入れてください。');
    consent.focus();
    return;
  }

  const btn = e.target.querySelector('button[type="submit"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '送信中...';
  }

  try {
    const files = Array.from(document.getElementById('images').files);
    if (files.length > MAX_IMAGES) {
      throw new Error('画像は' + MAX_IMAGES + '枚までです。');
    }
    const images = await Promise.all(files.map(compressImage));

    const payload = {
      action: 'submit',
      category: document.getElementById('category').value,
      tool: document.getElementById('tool').value,
      detail: detailWithEnv(),
      reply: document.getElementById('reply').checked ? '希望する' : '希望しない',
      images: images
    };

    const res = await callGas(payload);

    document.getElementById('issuedId').textContent = res.id;
    document.getElementById('issuedPassword').textContent = res.password;

    e.target.reset();
    updateBugFields();
    resetImageConsent(false);
    updateImageCount(0);
    document.getElementById('imageDetails').open = false;
    document.getElementById('fileName').textContent = IMAGE_HINT;
    show('complete');
  } catch (err) {
    alert('送信に失敗しました：' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'お問い合わせを送信する';
    }
  }
});

// 送信済みお問い合わせの確認処理
async function lookup() {
  const id = document.getElementById('lookupId').value.trim();
  const password = document.getElementById('lookupPassword').value.trim();
  const errEl = document.getElementById('lookupError');
  const btn = document.querySelector('#lookup button.primary');

  if (!id || !password) {
    errEl.textContent = '受付番号とパスワードを入力してください。';
    return;
  }

  errEl.textContent = '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '確認中...';
  }

  try {
    const res = await callGas({ action: 'lookup', id, password });
    currentId = id;
    currentPassword = password;
    renderThread(res.record);
    show('thread');
  } catch (err) {
    errEl.textContent = err.message;
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '確認する';
    }
  }
}

// お問い合わせ履歴の描画
function renderThread(record) {
  const followUps = record.messages.slice(1);
  const messagesHtml = followUps.map(m => `
    <div class="record">
      <strong>${m.from === 'admin' ? '管理者からの返信' : '追加メッセージ'}</strong>
      <p style="white-space:pre-wrap">${escapeHTML(m.text)}</p>
      <small>${escapeHTML(m.date)}</small>
    </div>
  `).join('');

  document.getElementById('threadContent').innerHTML = `
    <div class="notice">
      <strong>${escapeHTML(record.category)}｜${escapeHTML(record.tool)}</strong>
      <p>受付番号：${escapeHTML(record.id)}</p>
      <p>状態：${escapeHTML(record.status)}</p>
      <p style="white-space:pre-wrap">${escapeHTML(record.detail)}</p>
      ${record.imageNames.length
        ? '<p>添付ファイル：' + record.imageNames.map(escapeHTML).join('、') + '</p>'
        : ''}
    </div>
    ${messagesHtml}
  `;
}

// 追加メッセージの送信処理
async function sendUserMessage() {
  const text = document.getElementById('userMessage').value.trim();
  if (!text) return;

  const btn = document.querySelector('#thread button.primary');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '送信中...';
  }

  try {
    const res = await callGas({
      action: 'message',
      id: currentId,
      password: currentPassword,
      text: text
    });
    document.getElementById('userMessage').value = '';
    renderThread(res.record);
  } catch (err) {
    alert('送信に失敗しました：' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'メッセージを送信';
    }
  }
}
