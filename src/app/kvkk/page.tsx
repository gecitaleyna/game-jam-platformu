import type { Metadata } from 'next'
import Link from 'next/link'
import { getFeaturedEvent } from '@/modules/event/service'
import { INVENTORY, KEEP, NOTICE_DATE, NOTICE_VERSION } from '@/modules/privacy/policy'
import { SiteHeader } from '@/ui/chrome'

export const metadata: Metadata = { title: 'Kişisel verilerin korunması' }

export default async function Notice() {
  const contact = (await getFeaturedEvent())?.contactEmail
  return (
    <>
      <SiteHeader />
      <main id="icerik" className="band">
        <article className="stack wide">
          <div className="stack tight"><h1>Kişisel verilerin nasıl kullanılıyor?</h1><p className="soft">Aydınlatma metni, sürüm {NOTICE_VERSION}, {NOTICE_DATE}</p></div>
          <p>Bu platformu Balıkesir Üniversitesi Oyun Geliştirme Kampı ve Game Jam düzenleme ekibi kullanır. Bilgilerini yalnızca etkinlikleri yürütmek için topluyoruz; reklam için kullanmıyor, kimseye satmıyoruz.</p>
          <section className="stack"><h2>Neyi, neden saklıyoruz?</h2>
            <div className="keep">{INVENTORY.map((i) => <div key={i.data} className="card"><b>{i.data}</b><dl className="facts one"><div><dt>Neden</dt><dd>{i.why}</dd></div><div><dt>Kim görür</dt><dd>{i.who}</dd></div><div><dt>Ne kadar</dt><dd>{i.keep}</dd></div></dl></div>)}</div>
          </section>
          <section className="stack"><h2>Hangi hukuki sebeple?</h2><p>Başvurun ve katılımın, seninle kurduğumuz katılım ilişkisi için gereklidir. Ücret kayıtları hukuki yükümlülüğe, güvenlik kayıtları meşru menfaate dayanır (6698 sayılı Kanun, madde 5). Fotoğraf ve videoların herkese açılması senin seçimine bağlıdır ve bu seçimi istediğin an geri alabilirsin.</p></section>
          <section className="stack"><h2>Nerede duruyor, kime aktarılıyor?</h2><p>Bilgiler platformun veritabanında ve dışarıya kapalı dosya deposunda tutulur. Barındırma ve e-posta hizmeti sağlayanlar bu verileri yalnızca hizmeti sunmak için işler. Başvuruna GitHub adresi yazarsan organizatör sayfasında o hesabın herkese açık bilgileri GitHub’dan okunur.</p></section>
          <section className="stack"><h2>Haklarını nasıl kullanırsın?</h2>
            <ul className="list">
              <li>Verilerinin kopyasını <Link href="/panel/profil">Profil ve güvenlik</Link> sayfasından indirebilirsin.</li>
              <li>Hesabını aynı sayfadan silebilirsin. Etkinlikte görev aldıysan ya da yerin sürüyorsa önce organizatöre yazman gerekir.</li>
              <li>Etiketlendiğin paylaşımdan etiketini kaldırabilir, etiketlenmeyi tamamen kapatabilirsin.</li>
              <li>Yanlış bir bilginin düzeltilmesini ve işlenmesine itirazını organizatöre iletebilirsin{contact && <>: <a href={`mailto:${contact}`}>{contact}</a></>}.</li>
            </ul>
          </section>
          <section className="stack"><h2>Süre dolunca ne olur?</h2><p>Etkinliğin süresi dolunca transkriptin, sonra adın, numaran, telefonun, ortalaman ve yanıtların kendiliğinden silinir. Bölüm, sınıf ve başvuru sonucu istatistik için adsız kalır. Doğrulanmayan hesaplar {KEEP.unverifiedDays} gün, gönderilen e-postaların adresi {KEEP.mailDays} gün sonra silinir.</p></section>
          <section className="stack"><h2>Çerezler</h2><p>Yalnızca iki zorunlu çerez kullanıyoruz: giriş yaptığını hatırlayan oturum çerezi ve açık ya da koyu görünüm seçimin. İzleme ve reklam çerezi yok.</p></section>
        </article>
      </main>
    </>
  )
}
