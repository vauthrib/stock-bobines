import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params
    const codeUpper = code.toUpperCase()
    
    const bobine = await prisma.bobine.findUnique({
      where: { code_bobine: codeUpper },
      include: {
        reception: true,
        mouvements: {
          orderBy: { date_mouvement: 'desc' },
          take: 5
        }
      }
    })

    if (!bobine) {
      return NextResponse.json({ error: 'Bobine introuvable' }, { status: 404 })
    }

    // Poids resté à l'usine : les sorties vers l'usine ne portent pas de poids (la bobine
    // part avec tout son poids initial) et chaque retour ne rapporte que le poids restant
    // sur la bobine. Resté à l'usine = poids initial − poids du dernier retour
    // (96 kg partis, 33 kg revenus → 63 kg restés à l'usine, et non 33 kg).
    const [partVersUsine, dernierRetour] = await Promise.all([
      prisma.mouvement.findFirst({
        where: { bobine_id: bobine.id, type_mouvement: { in: ['SORTIE_USINE', 'TRANSFERT_VERS_USINE'] } }
      }),
      prisma.mouvement.findFirst({
        where: { bobine_id: bobine.id, type_mouvement: 'RETOUR_USINE' },
        orderBy: [{ date_mouvement: 'desc' }, { id: 'desc' }]
      })
    ])
    const poidsResteUsine = partVersUsine
      ? Math.max(0, parseFloat(bobine.poids_initial.toString()) - parseFloat((dernierRetour?.poids_mouvement ?? 0).toString()))
      : 0

    return NextResponse.json({ ...bobine, poids_reste_usine: poidsResteUsine })
  } catch (error) {
    console.error(error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}