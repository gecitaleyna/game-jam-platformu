import { revalidatePath } from 'next/cache'
import { submitVersion } from '@/modules/game/games'
import { MAX_PACKAGE_BYTES } from '@/modules/game/package'
import { versionSchema } from '@/modules/game/schema'
import { AppError, invalidFrom } from '@/server/errors'
import { assertSameOrigin, respond } from '@/server/http'
import { requireUser } from '@/server/session'
import { readUpload } from '@/server/upload'

export const POST = (request: Request) =>
  respond(async () => {
    assertSameOrigin(request)
    const user = await requireUser()
    const form = await readUpload(request, user.id, MAX_PACKAGE_BYTES, 'Oyun paketi 50 MB sınırını aşıyor.')
    const text = (name: string) => { const v = form.get(name); return typeof v === 'string' ? v : '' }
    const input = versionSchema.safeParse({ teamId: text('teamId'), notes: text('notes'), downloadUrl: text('downloadUrl') })
    if (!input.success) throw new AppError('INVALID', Object.values(invalidFrom(input.error).fields!)[0]!)
    const file = form.get('dosya')
    const upload = file instanceof File && file.size ? { name: file.name, data: new Uint8Array(await file.arrayBuffer()) } : null
    const { number, playable } = await submitVersion(user, input.data, upload)
    revalidatePath('/', 'layout')
    return Response.json({ message: `${number}. sürüm teslim edildi ve jüriye gidecek sürüm oldu.${upload ? (playable ? ' Tarayıcıda oynanabiliyor.' : ' Pakette index.html olmadığı için yalnızca indirilebilir.') : ''}` })
  })
