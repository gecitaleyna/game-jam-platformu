import { timingSafeEqual } from 'node:crypto'
import { runAttendanceMaintenance } from '@/modules/camp/attendance'
import { runAnnouncements } from '@/modules/notify/announcements'
import { runReminders } from '@/modules/notify/reminders'
import { runThemeAnnouncements } from '@/modules/jam/jam'
import { runCertificates } from '@/modules/certificate/certificates'
import { runResultAnnouncements } from '@/modules/jury/results'
import { runInvitationMaintenance } from '@/modules/selection/service'
import { runRetention } from '@/modules/privacy/retention'
import { env } from '@/server/env'
import { AppError } from '@/server/errors'
import { respond } from '@/server/http'
import { sendPendingMail } from '@/server/mail'

/** Dış zamanlayıcı çağırır: süresi dolan davetler kapanır, yedekler çağrılır, unutulan yoklamalar kapanır, jam teması, planlı duyurular, hatırlatmalar ve sonuçlar gider, hak edilen belgeler verilir, saklama süresi dolan kişisel veriler silinir, bekleyen e-postalar gönderilir. */
export const POST = (request: Request) =>
  respond(async () => {
    const given = Buffer.from(request.headers.get('authorization') ?? '')
    const expected = Buffer.from(`Bearer ${env().CRON_SECRET}`)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new AppError('FORBIDDEN', 'Bu istek kabul edilmedi.')
    const invitations = await runInvitationMaintenance()
    const attendance = await runAttendanceMaintenance()
    return Response.json({ invitations, attendance, themes: await runThemeAnnouncements(), announcements: await runAnnouncements(), reminders: await runReminders(), results: await runResultAnnouncements(), certificates: await runCertificates(), retention: await runRetention(), mail: await sendPendingMail(50) })
  })
