// ── Card detail view (Batch 2, item 8) — display only ──────────────
// Shows a card image large, with element + level as text, so the bottom
// text band baked into the artwork is readable. Protected card images
// are never modified; this only displays them bigger.
// Level is derived from the image file name ('-lv2-' = ★★ Lv2).

const ELEM_JA = { fire: '火', water: '水', plant: '草', light: '光', dark: '闇' };

export function cardLevelFromImage(imageSrc) {
  return typeof imageSrc === 'string' && imageSrc.includes('-lv2-') ? 2 : 1;
}

export function openCardDetail(imageSrc, element) {
  if (!imageSrc) return;
  let overlay = document.getElementById('card-detail-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'card-detail-overlay';
    overlay.className = 'card-detail-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'カード詳細');
    overlay.innerHTML =
      '<div class="card-detail-frame">' +
        '<img class="card-detail-img" alt="">' +
        '<div class="card-detail-info"></div>' +
        '<div class="card-detail-note">カードの文字はイラストの中に描かれています</div>' +
        '<button type="button" class="card-detail-close">✕ 閉じる</button>' +
      '</div>';
    // Tap anywhere (image, backdrop, close button) to close.
    overlay.addEventListener('click', closeCardDetail);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeCardDetail();
    });
  }
  const img = overlay.querySelector('.card-detail-img');
  img.src = imageSrc;
  const lv = cardLevelFromImage(imageSrc);
  const elemJa = ELEM_JA[element] || '';
  const info = overlay.querySelector('.card-detail-info');
  info.textContent = elemJa
    ? `${elemJa}属性 ・ ${lv === 2 ? '★★ Lv2' : '★ Lv1'}`
    : (lv === 2 ? '★★ Lv2' : '★ Lv1');
  overlay.classList.add('show');
  document.body.classList.add('card-detail-open');
}

export function closeCardDetail() {
  const overlay = document.getElementById('card-detail-overlay');
  if (overlay) overlay.classList.remove('show');
  document.body.classList.remove('card-detail-open');
}

export function isCardDetailOpen() {
  const overlay = document.getElementById('card-detail-overlay');
  return !!overlay && overlay.classList.contains('show');
}
