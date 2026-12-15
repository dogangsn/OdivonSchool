/**
 * Odivon markalı e-posta şablonları (HTML + düz metin). Saf fonksiyonlar:
 * test edilebilir, ağa dokunmaz. E-posta istemcileri CSS dosyası/style
 * etiketini güvenilir desteklemediği için stiller satır içi ve tablo düzenli.
 */

export interface MailContent {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Görünen addan ilk adı alır; boşsa "Merhaba" tek başına kalır. */
function greeting(name: string | undefined): string {
  const clean = (name ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 60);
  return clean ? `Merhaba ${clean},` : 'Merhaba,';
}

export function verificationMail(opts: { name?: string; email: string; link: string; appUrl: string }): MailContent {
  const { link, appUrl } = opts;
  const hello = greeting(opts.name);
  const subject = 'Odivon hesabını doğrula';
  const logo = `${appUrl}/logo.png`;
  const year = new Date().getUTCFullYear();

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Hesabını etkinleştirmek için tek bir tık kaldı.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td align="center" style="padding-bottom:20px;">
      <a href="${escapeHtml(appUrl)}" style="text-decoration:none;color:#4f46e5;font-size:22px;font-weight:800;">
        <img src="${escapeHtml(logo)}" width="44" height="44" alt="" style="vertical-align:middle;border:0;border-radius:10px;margin-right:8px;">
        <span style="vertical-align:middle;">Odivon</span>
      </a>
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:18px;box-shadow:0 8px 24px rgba(79,70,229,0.08);overflow:hidden;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="height:6px;background:#4f46e5;background-image:linear-gradient(90deg,#4f46e5,#8b5cf6,#0ea5e9);font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:36px 36px 12px;">
          <div style="font-size:40px;line-height:1;">✉️</div>
          <h1 style="margin:16px 0 8px;font-size:24px;line-height:1.3;color:#111827;">E-posta adresini doğrula</h1>
          <p style="margin:0 0 6px;font-size:16px;line-height:1.6;">${escapeHtml(hello)}</p>
          <p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#4b5563;">
            Odivon'a hoş geldin! Hesabını etkinleştirmek için aşağıdaki düğmeye tıkla.
            Bu adım, hesabının gerçekten sana ait olduğunu doğrulamamızı sağlar.
          </p>
        </td></tr>
        <tr><td align="center" style="padding:0 36px 28px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td align="center" bgcolor="#4f46e5" style="border-radius:12px;">
              <a href="${escapeHtml(link)}" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">E-postamı doğrula</a>
            </td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:0 36px 32px;">
          <p style="margin:0;font-size:13px;line-height:1.6;color:#6b7280;">
            Düğme çalışmazsa <a href="${escapeHtml(link)}" style="color:#4f46e5;font-weight:600;">bu bağlantıya</a> tıkla.
            Bağlantı güvenliğin için bir süre sonra geçersiz olur; süresi geçerse uygulamadan yeni bir e-posta isteyebilirsin.
          </p>
        </td></tr>
        <tr><td style="padding:18px 36px;background:#f9fafb;border-top:1px solid #eef0f4;">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#9ca3af;">
            Bu hesabı sen açmadıysan bu e-postayı yok sayabilirsin; adresin doğrulanmadan hiçbir işlem yapılmaz.
          </p>
        </td></tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:#9ca3af;">
      © ${year} Odivon · <a href="${escapeHtml(appUrl)}" style="color:#9ca3af;">school.odivon.com</a><br>
      Bu e-posta, Odivon hesabın için otomatik gönderildi.
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const text = `${hello}

Odivon'a hoş geldin! Hesabını etkinleştirmek için aşağıdaki bağlantıya tıkla:

${link}

Bu hesabı sen açmadıysan bu e-postayı yok sayabilirsin.

Odivon
${appUrl}`;

  return { subject, html, text };
}

/** Veliye öğrencinin giriş bilgileri (+ isteğe bağlı veli hesabı). */
export function parentInfoMail(o: {
  appUrl: string;
  parentName?: string;
  studentName: string;
  className?: string;
  teacherName?: string;
  username: string;
  password?: string;
  parentEmail: string;
  parentAccount: 'created' | 'linked' | 'other-role' | 'skipped';
  setPasswordLink?: string;
}): MailContent {
  const e = escapeHtml;
  const hello = o.parentName ? `Sayın ${o.parentName.slice(0, 60)},` : 'Sayın Veli,';
  const site = o.appUrl.replace(/^https?:\/\//, '');
  const loginUrl = `${o.appUrl}/giris`;
  const subject = `${o.studentName} için Odivon giriş bilgileri`;
  const from = [o.teacherName ? `${o.teacherName} öğretmen` : '', o.className ? `${o.className} sınıfı` : ''].filter(Boolean).join(', ');
  const year = new Date().getUTCFullYear();
  const row = (k: string, v: string) =>
    `<tr><td style="padding:10px 14px;font-size:13px;color:#6b7280;border-bottom:1px solid #eef0f4;width:42%;">${e(k)}</td><td style="padding:10px 14px;font-size:16px;font-weight:700;font-family:Consolas,Menlo,monospace;color:#111827;border-bottom:1px solid #eef0f4;">${e(v)}</td></tr>`;

  let parentBlock = '';
  let parentText = '';
  if (o.parentAccount === 'created' && o.setPasswordLink) {
    parentBlock = `
        <tr><td style="padding:8px 36px 8px;">
          <h2 style="margin:8px 0 6px;font-size:18px;color:#111827;">👪 Veli hesabınız hazır</h2>
          <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#4b5563;">Çocuğunuzun ödevlerini, test sonuçlarını ve öğretmen mesajlarını takip edebilmeniz için sizin adınıza bir <b>Odivon veli hesabı</b> açıldı ve çocuğunuza bağlandı. Giriş e-postanız: <b>${e(o.parentEmail)}</b></p>
        </td></tr>
        <tr><td align="center" style="padding:0 36px 24px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#0ea5e9" style="border-radius:12px;">
            <a href="${e(o.setPasswordLink)}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">Veli şifremi belirle</a>
          </td></tr></table>
          <p style="margin:10px 0 0;font-size:12px;color:#9ca3af;">Bağlantı bir süre sonra geçersiz olur; sonra giriş ekranındaki "Şifremi unuttum" ile yeni bağlantı alabilirsiniz.</p>
        </td></tr>`;
    parentText = `\nVeli hesabınız açıldı ve çocuğunuza bağlandı (giriş e-postası: ${o.parentEmail}).\nŞifrenizi belirlemek için: ${o.setPasswordLink}\n`;
  } else if (o.parentAccount === 'linked') {
    parentBlock = `
        <tr><td style="padding:8px 36px 20px;">
          <p style="margin:0;font-size:15px;line-height:1.6;color:#4b5563;">👪 Mevcut Odivon veli hesabınıza (<b>${e(o.parentEmail)}</b>) <b>${e(o.studentName)}</b> bağlandı. Veli panelinizden takip edebilirsiniz.</p>
        </td></tr>`;
    parentText = `\nMevcut Odivon veli hesabınıza (${o.parentEmail}) ${o.studentName} bağlandı.\n`;
  }

  const html = `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${e(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f5fb;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5fb;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td align="center" style="padding-bottom:20px;">
      <a href="${e(o.appUrl)}" style="text-decoration:none;color:#4f46e5;font-size:22px;font-weight:800;">
        <img src="${e(o.appUrl)}/logo.png" width="44" height="44" alt="" style="vertical-align:middle;border:0;border-radius:10px;margin-right:8px;"><span style="vertical-align:middle;">Odivon</span>
      </a>
    </td></tr>
    <tr><td style="background:#ffffff;border-radius:18px;box-shadow:0 8px 24px rgba(79,70,229,0.08);overflow:hidden;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="height:6px;background:#4f46e5;background-image:linear-gradient(90deg,#4f46e5,#8b5cf6,#0ea5e9);font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:32px 36px 8px;">
          <h1 style="margin:0 0 10px;font-size:22px;line-height:1.3;color:#111827;">🎒 ${e(o.studentName)} için giriş bilgileri</h1>
          <p style="margin:0 0 6px;font-size:15px;line-height:1.6;">${e(hello)}</p>
          <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#4b5563;">${from ? e(from) + ' tarafından ' : ''}çocuğunuz için Odivon öğrenci hesabı hazırlandı. Aşağıdaki bilgilerle <b>${e(site)}</b> adresinden giriş yapabilir.</p>
        </td></tr>
        <tr><td style="padding:0 36px 18px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eef0f4;border-radius:12px;border-collapse:separate;overflow:hidden;">
            ${row('Giriş adresi', site)}
            ${row('Kullanıcı adı', o.username)}
            ${o.password ? row('Şifre', o.password) : row('Şifre', 'Öğretmeninizin verdiği kartta')}
          </table>
        </td></tr>
        <tr><td align="center" style="padding:0 36px 22px;">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#4f46e5" style="border-radius:12px;">
            <a href="${e(loginUrl)}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;">Odivon'a giriş yap</a>
          </td></tr></table>
        </td></tr>
        ${parentBlock}
        <tr><td style="padding:18px 36px;background:#f9fafb;border-top:1px solid #eef0f4;">
          <p style="margin:0;font-size:12px;line-height:1.6;color:#9ca3af;">Bu bilgileri kimseyle paylaşmayın. Şifre unutulursa öğretmen yenisini verebilir. Öğrenci hesabında e-posta adresi tutulmaz; yalnızca ad, kullanıcı adı ve sınıf bilgisi saklanır.</p>
        </td></tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:20px 8px 0;font-size:12px;line-height:1.6;color:#9ca3af;">© ${year} Odivon · <a href="${e(o.appUrl)}" style="color:#9ca3af;">${e(site)}</a></td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = `${hello}

${from ? from + ' tarafından ' : ''}${o.studentName} için Odivon öğrenci hesabı hazırlandı.

Giriş adresi: ${site}
Kullanıcı adı: ${o.username}
Şifre: ${o.password || 'Öğretmeninizin verdiği kartta'}
${parentText}
Bu bilgileri kimseyle paylaşmayın.

Odivon
${o.appUrl}`;
  return { subject, html, text };
}
