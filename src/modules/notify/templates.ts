type Template = { group: string; label: string; subject: string; body: string; link: string; vars: Record<string, string> }

/**
 * Etkinlik e-postalarının varsayılan metinleri. Organizatör her birini kendi etkinliği için değiştirebilir.
 * Selamlama ve bağlantı metnin parçası değildir, gönderirken eklenir; düzenlerken kaybolamaz.
 * Hesap güvenliği e-postaları (doğrulama, parola) bilerek burada yok: etkinlik sahibi onları değiştiremez.
 */
export const TEMPLATES = {
  basvuru_alindi: { group: 'Başvuru', label: 'Başvuru alındı', subject: 'Başvurun alındı: {etkinlik}', body: '{etkinlik} için başvurunu aldık. Başvurun artık kilitli.', link: 'Durumunu izle', vars: {} },
  basvuru_duzeltildi: { group: 'Başvuru', label: 'Düzeltilmiş başvuru alındı', subject: 'Düzeltmen alındı: {etkinlik}', body: '{etkinlik} için düzelttiğin başvuruyu aldık. Başvurun yeniden kilitlendi.', link: 'Durumunu izle', vars: {} },
  duzeltme_acildi: { group: 'Başvuru', label: 'Düzeltme talebi onaylandı', subject: 'Başvurun düzeltmeye açıldı', body: 'Başvurunu bir kez düzenleyip yeniden gönderebilirsin. Göndermezsen önceki başvurun geçerli kalır.\n\n{not}', link: 'Başvurunu düzelt', vars: { not: 'Organizatörün notu, varsa' } },
  duzeltme_reddedildi: { group: 'Başvuru', label: 'Düzeltme talebi reddedildi', subject: 'Düzeltme talebin onaylanmadı', body: 'Başvurun gönderdiğin hâliyle geçerli.\n\n{not}', link: 'Başvurunu gör', vars: { not: 'Organizatörün notu, varsa' } },
  basvuru_hatirlat: { group: 'Başvuru', label: 'Hatırlatma: taslak başvuru', subject: 'Başvurun henüz gönderilmedi: {etkinlik}', body: 'Taslağın duruyor ama başvurun gönderilmedi. Son başvuru {tarih}.', link: 'Taslağa devam et', vars: { tarih: 'Son başvuru tarihi' } },
  davet: { group: 'Kabul', label: 'Kabul ve katılım onayı', subject: 'Kabul edildin: {etkinlik}', body: '{etkinlik} için kabul edildin! Yerini ayırdık.\nKatılıp katılmayacağını {tarih} tarihine kadar bildir, yoksa yerin sıradaki adaya geçer.', link: 'Daveti yanıtla', vars: { tarih: 'Son yanıt tarihi' } },
  davet_hatirlat: { group: 'Kabul', label: 'Hatırlatma: katılım onayı', subject: 'Yerini onaylamayı unutma: {etkinlik}', body: 'Katılım onayını bekliyoruz. {tarih} tarihine kadar yanıt vermezsen yerin sıradaki adaya geçer.', link: 'Daveti yanıtla', vars: { tarih: 'Son yanıt tarihi' } },
  yedek: { group: 'Kabul', label: 'Yedek liste', subject: 'Yedek listedesin: {etkinlik}', body: 'Başvurun yedek listeye alındı. Yer açılırsa sıraya göre sana davet göndereceğiz.', link: 'Ayrıntılar', vars: {} },
  ret: { group: 'Kabul', label: 'Kabul edilmedi', subject: 'Başvuru sonucun: {etkinlik}', body: 'Bu kez sana yer açamadık. Sonraki etkinliklere yeniden başvurabilirsin; bu başvurun o zaman öncelik puanı kazandırabilir.', link: 'Ayrıntılar', vars: {} },
  katilim: { group: 'Kabul', label: 'Katılım onaylandı', subject: 'Katılımın onaylandı: {etkinlik}', body: 'Katılımını aldık. Kamp {tarih} tarihinde başlıyor: {yer}\nGelemeyecek olursan kamptan önce panelden bildir, yerin yedekteki adaya geçsin.', link: 'Panelin', vars: { tarih: 'Kampın başlangıcı', yer: 'Etkinliğin yeri' } },
  ekip: { group: 'Ekip', label: 'Ekibe eklendi', subject: 'Ekibe eklendin: {etkinlik}', body: '{etkinlik} etkinliğine “{gorev}” olarak eklendin.', link: 'Panelini aç', vars: { gorev: 'Verilen görev' } },
  egitim_yeni: { group: 'Kamp', label: 'Programa eğitim eklendi', subject: 'Yeni eğitim: {egitim}', body: 'Programa “{egitim}” eklendi.\n{yeni}', link: 'Eğitimi aç', vars: { egitim: 'Eğitimin adı', yeni: 'Zamanı ve yeri' } },
  egitim_degisti: { group: 'Kamp', label: 'Program değişti', subject: 'Program değişti: {egitim}', body: '“{egitim}” eğitiminin zamanı veya yeri değişti.\nEski: {eski}\nYeni: {yeni}', link: 'Eğitimi aç', vars: { egitim: 'Eğitimin adı', eski: 'Eski zamanı ve yeri', yeni: 'Yeni zamanı ve yeri' } },
  egitim_iptal: { group: 'Kamp', label: 'Eğitim iptal edildi', subject: 'Eğitim iptal edildi: {egitim}', body: '“{egitim}” yapılmayacak.\n{yeni}', link: 'Programı gör', vars: { egitim: 'Eğitimin adı', yeni: 'Planlanan zamanı ve yeri' } },
  egitim_geri: { group: 'Kamp', label: 'Eğitim yeniden programda', subject: 'Eğitim yeniden programda: {egitim}', body: '“{egitim}” yeniden programa alındı.\n{yeni}', link: 'Eğitimi aç', vars: { egitim: 'Eğitimin adı', yeni: 'Zamanı ve yeri' } },
  egitim_hatirlat: { group: 'Kamp', label: 'Hatırlatma: yaklaşan eğitim', subject: 'Eğitim yaklaşıyor: {egitim}', body: '“{egitim}” {tarih} tarihinde başlıyor.\nYer: {yer}', link: 'Eğitimi aç', vars: { egitim: 'Eğitimin adı', tarih: 'Başlangıcı', yer: 'Yeri' } },
  soru: { group: 'Kamp', label: 'Eğitmene yeni soru', subject: 'Yeni soru: {egitim}', body: '“{egitim}” eğitiminde yeni bir soru var:\n\n{soru}', link: 'Yanıtla', vars: { egitim: 'Eğitimin adı', soru: 'Sorunun metni' } },
  yanit: { group: 'Kamp', label: 'Soru yanıtlandı', subject: 'Sorun yanıtlandı: {egitim}', body: 'Sorun:\n{soru}\n\nYanıt:\n{yanit}', link: 'Eğitimi aç', vars: { egitim: 'Eğitimin adı', soru: 'Sorunun metni', yanit: 'Yanıtın metni' } },
  devam: { group: 'Kamp', label: 'Devam uyarısı', subject: 'Devam uyarısı: {etkinlik}', body: 'Devam oranın {oran}. Koşul en az {kosul}.\nBir yanlışlık ya da mazeretin varsa {iletisim} adresine yaz.', link: 'Durumunu gör', vars: { oran: 'Kişinin devam oranı', kosul: 'En az devam oranı', iletisim: 'Etkinliğin e-postası' } },
  girdi: { group: 'Takım ve jam', label: 'Hatırlatma: yaratıcı girdiler', subject: 'Yaratıcı girdilerin eksik: {etkinlik}', body: 'Takım oyununa ilham verecek girdilerinden {sayi} tanesi eksik. Son tarih {tarih}.', link: 'Tamamla', vars: { sayi: 'Eksik girdi sayısı', tarih: 'Son tarih' } },
  takim: { group: 'Takım ve jam', label: 'Takım belli oldu', subject: 'Takımın belli oldu: {etkinlik}', body: '{takim} takımındasın:\n{uyeler}', link: 'Çalışma alanınız', vars: { takim: 'Takımın adı', uyeler: 'Üyelerin listesi' } },
  takim_degisti: { group: 'Takım ve jam', label: 'Takım değişti', subject: 'Takımın değişti: {etkinlik}', body: '{durum}\nGerekçe: {gerekce}', link: 'Jam sayfası', vars: { durum: 'Yeni takım ya da ayrılma bilgisi', gerekce: 'Organizatörün gerekçesi' } },
  tema: { group: 'Takım ve jam', label: 'Tema açıklandı', subject: 'Jam teması açıklandı: {etkinlik}', body: 'Tema: {tema}\n{aciklama}\n\nKolay gelsin!', link: 'Jam sayfası', vars: { tema: 'Temanın adı', aciklama: 'Temanın açıklaması' } },
  uzatma: { group: 'Takım ve jam', label: 'Jam süresi uzadı', subject: 'Jam süresi uzadı: {etkinlik}', body: 'Yeni bitiş: {tarih} ({ek} ek süre).\nNeden: {gerekce}', link: 'Jam sayfası', vars: { tarih: 'Yeni bitiş', ek: 'Eklenen süre', gerekce: 'Uzatma nedeni' } },
  destek: { group: 'Takım ve jam', label: 'Eğitmene destek isteği', subject: 'Destek isteği: {takim}', body: '{takim} takımı yardım istiyor.\n{konu}\n\n{mesaj}', link: 'Üstlen', vars: { takim: 'Takımın adı', konu: 'Talebin konusu', mesaj: 'Talebin metni' } },
  destek_yaniti: { group: 'Takım ve jam', label: 'Destek yanıtı', subject: 'Destek yanıtı: {konu}', body: '{mesaj}', link: 'Çalışma alanınız', vars: { konu: 'Talebin konusu', mesaj: 'Yanıtın metni' } },
  teslim_hatirlat: { group: 'Teslim ve jüri', label: 'Hatırlatma: oyun teslimi', subject: 'Oyununuz henüz teslim edilmedi: {etkinlik}', body: '{takim} takımının teslimi yok. Son tarih {tarih}. Büyük dosyalar yavaş yüklenir, son dakikaya bırakmayın.', link: 'Teslim et', vars: { takim: 'Takımın adı', tarih: 'Son teslim' } },
  ek_teslim: { group: 'Teslim ve jüri', label: 'Takıma ek teslim süresi', subject: 'Ek teslim süresi: {etkinlik}', body: '{takim} takımı oyununu {tarih} tarihine kadar teslim edebilir.\nNeden: {gerekce}', link: 'Teslim et', vars: { takim: 'Takımın adı', tarih: 'Yeni son tarih', gerekce: 'Ek sürenin nedeni' } },
  juri: { group: 'Teslim ve jüri', label: 'Hatırlatma: jüri değerlendirmesi', subject: 'Bekleyen değerlendirmeler: {etkinlik}', body: 'Şu oyunlar değerlendirmeni bekliyor:\n{oyunlar}', link: 'Değerlendir', vars: { oyunlar: 'Bekleyen oyunların listesi' } },
  sonuc: { group: 'Teslim ve jüri', label: 'Sonuçlar açıklandı', subject: 'Sonuçlar açıklandı: {etkinlik}', body: 'Kazananlar belli oldu. Tebrikler ve emeğin için teşekkürler!', link: 'Kazananları gör', vars: {} },
  belge: { group: 'Belge ve görev', label: 'Belge hazır', subject: 'Belgen hazır: {etkinlik}', body: 'Adına düzenlenen belge:\n{belgeler}\n\nPanelinden indirebilirsin. Üzerindeki numara veya karekodla herkes doğrulayabilir.', link: 'Belgelerini aç', vars: { belgeler: 'Belgelerin adı ve numarası' } },
  belge_iptal: { group: 'Belge ve görev', label: 'Belge iptal edildi', subject: 'Belgen iptal edildi: {etkinlik}', body: '{belge} iptal edildi.\nGerekçe: {gerekce}', link: 'Belgelerini aç', vars: { belge: 'Belgenin adı ve numarası', gerekce: 'Organizatörün gerekçesi' } },
  gorev: { group: 'Belge ve görev', label: 'Organizatöre görev verildi', subject: 'Yeni görevin var: {gorev}', body: '{etkinlik} için sana bir görev verildi: {gorev}\n{tarih}', link: 'Görevi aç', vars: { gorev: 'Görevin adı', tarih: 'Son tarih, varsa' } },
} as const satisfies Record<string, Template>

export type TemplateKey = keyof typeof TEMPLATES
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[]
export const templateOf = (key: TemplateKey): Template => TEMPLATES[key]

export const COMMON_VARS: Record<string, string> = { etkinlik: 'Etkinliğin adı', ad: 'Kişinin adı' }
export const varsOf = (key: TemplateKey) => ({ ...COMMON_VARS, ...templateOf(key).vars })

const VAR = /\{([^{}\s]+)\}/g
/** Metinde olup bu şablonda karşılığı olmayan alanlar. */
export const unknownVars = (key: TemplateKey, text: string) => [...new Set([...text.matchAll(VAR)].map((m) => m[1]!).filter((v) => !(v in varsOf(key))))]

/** Tek geçişte doldurur: kişinin yazdığı metindeki süslü ayraçlar yeniden yorumlanmaz. */
export const fill = (text: string, vars: Record<string, string>) => text.replace(VAR, (all, name: string) => (Object.hasOwn(vars, name) ? vars[name]! : all)).replace(/\n{3,}/g, '\n\n').trim()
