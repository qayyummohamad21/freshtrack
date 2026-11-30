// Landing page interactions
const nav = document.getElementById('nav');
document.getElementById('navToggle').addEventListener('click', () => nav.classList.toggle('open'));
document.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => nav.classList.remove('open')));
window.addEventListener('scroll', () => nav.classList.toggle('scrolled', window.scrollY > 10), { passive: true });

async function startDemo(btn) {
  btn.disabled = true;
  btn.textContent = 'Loading demo…';
  try {
    const r = await fetch('/api/auth/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error();
    location.href = '/app#/dashboard';
  } catch {
    btn.disabled = false;
    btn.textContent = 'Try the demo';
    alert('Could not start the demo. Is the server running?');
  }
}
document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => startDemo(b)));

// If already logged in, swap the nav buttons for "Open app"
fetch('/api/me').then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d) return;
  const first = d.user.name.split(' ')[0].replace(/[<>&"]/g, '');
  document.getElementById('navCta').innerHTML = `<a href="/app#/dashboard" class="btn btn-primary btn-sm">Open app, ${first} →</a>`;
}).catch(() => {});

// Draw real, scannable QR codes on the example containers
document.querySelectorAll('[data-qr]').forEach((el) => {
  if (window.FreshQR) el.innerHTML = FreshQR.svg(location.origin + '/c/' + el.dataset.qr, { size: 96 });
});
