/** يصغّر صورة مختارة إلى حد أقصى للعرض والارتفاع ويعيدها كـ data URL صغير (JPEG). */
export function shrinkImage(file: File, maxW = 320, maxH = 320, q = 0.85): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('تعذر قراءة الصورة'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error('صيغة الصورة غير مدعومة'));
      img.onload = () => {
        const r = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * r)), h = Math.max(1, Math.round(img.height * r));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
        res(c.toDataURL('image/jpeg', q));
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}
