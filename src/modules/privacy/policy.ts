/** Metin değişince artırılır; başvuru, gönderildiği andaki sürümü saklar. */
export const NOTICE_VERSION = 1
export const NOTICE_DATE = '27 Aralık 2026'

/** Etkinlikten bağımsız süreler (gün). Transkript ve başvuru süreleri etkinliğin ayarındadır. */
export const KEEP = { unverifiedDays: 30, sessionDays: 30, orphanFileDays: 2, mailDays: 180, auditDays: 730 } as const

/** Aydınlatma sayfasındaki tablo ile zamanlanmış temizlik aynı değerleri kullanır; metin ile davranış ayrışamaz. */
export const INVENTORY = [
  { data: 'Hesap: ad, öğrenci e-postası, parolanın geri çevrilemeyen özeti', why: 'Giriş yapabilmen ve sana ulaşabilmemiz', who: 'Sen, sistem yöneticisi ve başvurduğun etkinliğin organizatörleri; adını aynı etkinliktekiler de görür', keep: 'Hesabını silene kadar' },
  { data: 'Başvuru: öğrenci numarası, telefon, bölüm, sınıf, not ortalaması, yanıtların', why: 'Başvurunun değerlendirilmesi', who: 'Sen ve o etkinliğin organizatörleri', keep: 'Etkinliğe göre; genellikle sonuçlardan sonra 36 ay' },
  { data: 'Transkript', why: 'Not ortalamasının doğrulanması', who: 'Sen ve o etkinliğin organizatörleri; her açılış kayda geçer', keep: 'Etkinliğe göre; genellikle sonuçlardan sonra 12 ay' },
  { data: 'Yoklama, takım, teslim ve belgeler', why: 'Kampın yürütülmesi ve belgelerin verilmesi', who: 'Sen, eğitmenler ve organizatörler', keep: 'Etkinlik arşivinde; hesabını silince adın kalkar' },
  { data: 'Fotoğraf, video ve yorumlar', why: 'Etkinliğin paylaşım alanı', who: 'Senin seçtiğin kitle: etkinliktekiler ya da herkes', keep: 'Sen silene kadar' },
  { data: 'Eğitmen ücretleri', why: 'Ödemenin yapılması ve belgelenmesi', who: 'İlgili eğitmen ve organizatörler', keep: 'Mali kayıt olarak saklanır' },
  { data: 'Oturum ve işlem kayıtları: cihaz türü, tarih, yapılan işlem', why: 'Hesap güvenliği ve denetim', who: 'Sen (oturumların), yöneticiler', keep: `Oturumlar kapandıktan sonra ${KEEP.sessionDays} gün, işlem kayıtları ${KEEP.auditDays / 365} yıl` },
] as const
