const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ADMIN_KEY = process.env.ADMIN_KEY || "093kboap";
const SECRET = process.env.SECRET || "mingjie-vip-secret-093kboap";

function sign(data) {
  return crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
}
function makeToken(role, minutes) {
  const payload = { role, exp: Date.now() + Number(minutes) * 60 * 1000, iat: Date.now() };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return data + "." + sign(data);
}
function verifyToken(token) {
  if (!token || !token.includes(".")) return { ok: false };
  const [data, sig] = token.split(".");
  if (sign(data) !== sig) return { ok: false };
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (Date.now() > payload.exp) return { ok: false, expired: true, payload };
    return { ok: true, payload };
  } catch {
    return { ok: false };
  }
}
function page(title, body) {
  return `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at top,#1c1018,#07070b 70%);color:white;font-family:"Microsoft JhengHei",Arial;padding:20px}
.wrap{max-width:1180px;margin:0 auto}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;border-bottom:2px solid #ff4fa3;padding-bottom:16px}
h1{margin:0;font-size:34px}.pink{color:#ff4fa3}.box{background:rgba(20,20,25,.95);border:1px solid #3b3039;border-radius:14px;padding:28px;box-shadow:0 18px 50px rgba(0,0,0,.45);margin-bottom:18px}
.login{max-width:430px;margin:12vh auto}h2{text-align:center;margin:0 0 20px;font-size:26px}label{display:block;margin:18px 0 8px}
input,select{width:100%;padding:16px;border-radius:8px;border:1px solid #b72a73;background:#111;color:white;font-size:17px}
button,a.btn{display:inline-block;border:0;border-radius:8px;background:linear-gradient(90deg,#ff2d86,#ff62ad);color:white;padding:15px 28px;font-size:17px;font-weight:800;text-decoration:none;cursor:pointer}
.red{background:#dc3545!important}.center{text-align:center}.muted{color:#aaa}.row{display:grid;grid-template-columns:1fr auto;gap:14px;align-items:center}
code{display:block;background:#111;padding:16px;border:1px solid #b72a73;border-radius:8px;word-break:break-all;color:#ff4fa3;font-size:18px}
.resultTitle{text-align:center;color:#ff4fa3;font-size:30px;font-weight:900;margin-bottom:20px}.infoGrid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;margin:26px 0}
.info{background:#202027;border-radius:12px;padding:18px;font-size:20px}.footer{text-align:center;color:#ff4fa3;margin-top:28px;font-weight:900}
@media(max-width:700px){.top{display:block}.row,.infoGrid{grid-template-columns:1fr}h1{font-size:27px}.box{padding:20px}}
</style></head><body>${body}</body></html>`;
}

module.exports = async (req, res) => {
  const url = new URL(req.url, "https://" + req.headers.host);
  const pathname = url.pathname;

  if (pathname === "/" || pathname === "/admin") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(page("AI百家系統", `<div class="login box"><h2>AI百家系統</h2><div class="center muted">後台金鑰登入</div><form method="POST" action="/admin/login"><label>金鑰：</label><input name="adminKey" placeholder="請輸入金鑰"><button style="width:100%;margin-top:18px" type="submit">登入</button></form></div>`));
  }

  if (pathname === "/admin/login" && req.method === "POST") {
    const body = await getBody(req);
    if (body.adminKey !== ADMIN_KEY) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(page("登入失敗", `<div class="login box center"><h2>金鑰錯誤</h2><a class="btn" href="/admin">返回</a></div>`));
    }
    res.statusCode = 302;
    res.setHeader("Location", "/manage?adminKey=" + encodeURIComponent(ADMIN_KEY));
    return res.end();
  }

  if (pathname === "/manage") {
    if (url.searchParams.get("adminKey") !== ADMIN_KEY) {
      res.statusCode = 302; res.setHeader("Location", "/admin"); return res.end();
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(page("AI百家系統後台管理", manageHtml(ADMIN_KEY)));
  }

  if (pathname === "/create" && req.method === "POST") {
    const body = await getBody(req);
    if (body.adminKey !== ADMIN_KEY) {
      res.statusCode = 302; res.setHeader("Location", "/admin"); return res.end();
    }
    const minutes = Math.max(5, Math.min(1440, Number(body.minutes || 60)));
    const role = body.role || "玩家";
    const token = makeToken(role, minutes);
    const link = `https://${req.headers.host}/cl3/${encodeURIComponent(token)}`;
    const expireAt = new Date(Date.now() + minutes * 60 * 1000).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(page("已產生分享網址", manageHtml(ADMIN_KEY, link, role, minutes, expireAt)));
  }

  if (pathname.startsWith("/cl3/")) {
    const token = decodeURIComponent(pathname.replace("/cl3/", ""));
    const check = verifyToken(token);
    if (!check.ok) {
      res.statusCode = 403;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end(page("連結無效", `<div class="login box center"><h2>連結已過期或無效</h2><p class="muted">請聯繫冥界高級VIP重新開通</p><a class="btn" href="/admin">返回</a></div>`));
    }
    const file = fs.readFileSync(path.join(process.cwd(), "public", "app.html"), "utf8");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(file);
  }

  res.statusCode = 404;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(page("找不到頁面", `<div class="login box center"><h2>404</h2><a class="btn" href="/admin">回後台</a></div>`));
};

function manageHtml(adminKey, link="", role="玩家", minutes=60, expireAt="") {
  return `<div class="wrap">
    <div class="top"><h1><span class="pink">AI</span>百家系統 後台管理</h1><div>Unknown（agent） <a class="btn red" href="/admin" style="margin-left:12px">登出</a></div></div>
    <div class="box"><form method="POST" action="/create"><input type="hidden" name="adminKey" value="${adminKey}">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px">
        <div><label>角色：</label><select name="role"><option value="玩家">玩家</option><option value="代理">代理</option><option value="測試">測試</option></select></div>
        <div><label>時效(分鐘)：</label><input name="minutes" value="${minutes}" type="number" min="5" max="1440"><div class="muted" style="margin-top:8px">可輸入 5 ~ 1440 分鐘</div></div>
      </div>
      <div class="center" style="margin-top:26px"><button type="submit">🔗 產生分享網址（CL3）</button></div>
      <div class="center muted" style="margin-top:14px">產生後會得到一個專屬網址，客人點開即可直接進入系統</div>
    </form></div>
    ${link ? `<div class="box"><div class="resultTitle">🔗 已產生分享網址</div>
      <label>專屬網址（CL3）</label><div class="row"><code id="shareLink">${link}</code><button onclick="copyLink()">複製</button></div>
      <div class="infoGrid"><div class="info">角色<br><b>${role}</b></div><div class="info">時效<br><b>${minutes} 分鐘</b></div><div class="info">到期時間<br><b>${expireAt}</b></div></div>
      <hr style="border-color:#333"><h3 class="pink">使用說明</h3><p class="muted">將上方網址複製後，發送給您的會員。</p><p class="muted">會員點擊網址即可直接進入 AI 百家系統。</p><p class="muted">網址到期後將自動失效，無法再使用。</p>
    </div><script>function copyLink(){navigator.clipboard.writeText(document.getElementById("shareLink").innerText);alert("已複製分享網址");}</script>` : ""}
    <div class="footer">冥界高級VIP</div>
  </div>`;
}

function getBody(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", chunk => data += chunk);
    req.on("end", () => {
      const params = new URLSearchParams(data);
      const obj = {};
      for (const [k,v] of params.entries()) obj[k] = v;
      resolve(obj);
    });
  });
}