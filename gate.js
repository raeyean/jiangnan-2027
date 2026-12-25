"use strict";
// 网上版本的密码页：用密码解开 vault.json（AES-GCM，密钥用 PBKDF2 从密码导出），再把网页内容和程序放进来。
// 勾了“记住”的话，导出的密钥存在这台设备的浏览器里，下次直接打开。由 tools/build-site.mjs 生成的 index.html 载入。
(async () => {
  const KEY_STORE = "trip.key";
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const form = document.getElementById("gate-form"), err = document.getElementById("gate-err");
  let vault;
  try {
    vault = await fetch("vault.json", {cache: "no-cache"}).then(r => r.json());
  } catch (e) {
    form.hidden = false;
    err.textContent = "读不到行程资料，请联网后重新打开。";
    return;
  }
  const open = async key => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: b64(vault.iv)}, key, b64(vault.data))));
  const start = payload => {
    document.getElementById("gate").remove();
    document.body.insertAdjacentHTML("afterbegin", payload.html);
    // 内容自带样式；<head> 里那份 app.css 只给密码页用，还可能是浏览器存着的旧版，所以拿掉
    document.querySelector('link[href="app.css"]')?.remove();
    for (const code of payload.scripts) {
      const s = document.createElement("script");
      s.textContent = code;
      document.body.appendChild(s);
    }
  };

  const saved = localStorage.getItem(KEY_STORE);
  if (saved) {
    try {
      return start(await open(await crypto.subtle.importKey("raw", b64(saved), "AES-GCM", false, ["decrypt"])));
    } catch (e) {
      localStorage.removeItem(KEY_STORE);
    }
  }
  form.hidden = false;
  document.getElementById("gate-pw").focus();
  form.addEventListener("submit", async e => {
    e.preventDefault();
    err.textContent = "正在打开…";
    const pw = document.getElementById("gate-pw").value;
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({name: "PBKDF2", salt: b64(vault.salt), iterations: vault.iter, hash: "SHA-256"}, base, {name: "AES-GCM", length: 256}, true, ["decrypt"]);
    let payload;
    try {
      payload = await open(key);
    } catch (e2) {
      err.textContent = "密码不对，请再试一次。";
      return;
    }
    if (document.getElementById("gate-remember").checked) localStorage.setItem(KEY_STORE, toB64(await crypto.subtle.exportKey("raw", key)));
    start(payload);
  });
})();
