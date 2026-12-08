
'use client'

import { useState, useEffect, useRef, useMemo, Fragment, type CSSProperties } from 'react'
import { Html5QrcodeScanner } from 'html5-qrcode'
import { QRCodeSVG } from 'qrcode.react'
import { REVETEMENTS_BASE, couleurRevetementDefaut, classeStyleDurete, COULEURS_PROPOSEES, STYLES_DURETE } from '@/lib/revetement'
import { nombreCsv } from '@/lib/csv'
import { SITE, URL_SITE, degradeSite } from '@/lib/site'
import { isoJour, jourIlYaMois, mouvementsPeriode, poidsMouvements, libellePeriode, poidsLorsMouvements, poidsAffiche, versUsine, dansPeriode, poidsNet, poidsResteUsine } from '@/lib/analyse'

// ================= TYPES =================

type Bobine = {
  id: number
  code_bobine: string
  poids_initial: string
  poids_actuel: string
  statut: string
  lieu: string
  num_commande_fabrication: string | null
  mouvements?: {
    id: number
    type_mouvement: string
    poids_mouvement: string
    date_mouvement: string
    lieu_destination: string | null
    client: string | null
    n_commande_client: string | null
    texte_libre: string | null
  }[]
  reception: {
    code_fournisseur: string
    num_commande: string
    num_type_produit: string
    matiere: string
    type_materiel: string
    diametre_fil: string | null
    largeur_feuillard: string | null
    longueur_feuillard: string | null
    durete: string
    revetement: string
    date_reception: string
  }
}

type ReceptionData = {
  code_fournisseur: string
  num_commande: string
  num_type_produit: string
  type_materiel: string
  diametre_fil?: string
  longueur_feuillard?: string
  largeur_feuillard?: string
  matiere: string
  durete: string
  revetement: string
  date_reception: string
  nombre_bobines: number
  poids_bobines: number[]
}
type AutreSection = 'actions' | 'items' | 'lots' | 'users' | 'history' | 'operations' | 'export' | 'backup' | 'reset'

// Une ligne de l'historique des opérations (mouvements de bobines)
type Operation = {
  id: number
  date_mouvement: string
  code_bobine: string
  lot: string
  fournisseur: string
  type_mouvement: string
  poids_mouvement: string
  lieu_destination: string | null
  client: string | null
  n_commande_client: string | null
  texte_libre: string | null
  utilisateur: string | null
  num_commande_fabrication: string | null
  dimension: string
  matiere: string
  durete: string
  revetement: string
}

const APP_VERSION = 'V1.59'

// Nombre maximum de bobines par lot (même limite que l'API /api/receptions)
const MAX_BOBINES_PAR_LOT = 250

// Libellés affichables des types de pointage
const LABELS_TYPE_MOUVEMENT: Record<string, string> = {
  ENTREE_FOURNISSEUR: '➡️ Entrée en stock',
  SORTIE_USINE: '📤 Sortie vers usine',
  RETOUR_USINE: '🔙 Retour usine',
  SORTIE_DECHET: '🗑️ Rebut',
  TRANSFERT_VERS_USINE: '➡️ Vers usine',
  TRANSFERT_VERS_STOCK: '➡️ Vers stock',
  TRANSFERT_VERS_DECHET: '➡️ Vers déchet'
}

// Sens du mouvement de bobine, pour l'historique des opérations
const SENS_MOUVEMENT: Record<string, { label: string; classe: string }> = {
  ENTREE_FOURNISSEUR: { label: '⬅️ Entrée (fournisseur)', classe: 'text-green-700' },
  TRANSFERT_VERS_USINE: { label: '➡️ Sortie (vers usine)', classe: 'text-purple-700' },
  SORTIE_USINE: { label: '➡️ Sortie (vers usine)', classe: 'text-purple-700' },
  RETOUR_USINE: { label: '⬅️ Entrée (retour usine)', classe: 'text-indigo-700' },
  TRANSFERT_VERS_STOCK: { label: '⬅️ Entrée (vers stock)', classe: 'text-blue-700' },
  SORTIE_DECHET: { label: '➡️ Sortie (rebut)', classe: 'text-red-700' },
  TRANSFERT_VERS_DECHET: { label: '➡️ Sortie (vers rebut)', classe: 'text-red-700' }
}

type MouvementProduit = {
  id: number
  date_mouvement: string
  code_bobine: string
  type_mouvement: string
  poids_mouvement: string
  lieu_destination: string | null
  n_commande_client: string | null
  client: string | null
  texte_libre: string | null
}

// --- Types pour l'analyse des mouvements (/api/analyse) ---
type MvtAnalyse = {
  id: number
  type_mouvement: string
  poids_mouvement: string
  date_mouvement: string
  lieu_destination: string | null
  client: string | null
  n_commande_client: string | null
  texte_libre: string | null
}

type BobineAnalyse = {
  id: number
  code_bobine: string
  poids_initial: string
  poids_actuel: string
  statut: string
  lieu: string
  num_commande_fabrication: string | null
  mouvements: MvtAnalyse[]
  reception: {
    code_fournisseur: string
    num_commande: string
    num_type_produit: string
    type_materiel: string
    diametre_fil: string | null
    largeur_feuillard: string | null
    longueur_feuillard: string | null
    matiere: string
    durete: string
    revetement: string
    date_reception: string
  }
}

// Une ligne d'analyse = une bobine avec ses événements extraits
type LigneAnalyse = {
  id: number
  code: string
  lot: string
  fournisseur: string
  numCommande: string
  typeProduit: string
  dimension: string
  matiere: string
  durete: string
  revetement: string
  dateReception: string
  poidsInitial: number
  poidsActuel: number
  statut: string
  lieu: string
  numCmdFab: string | null
  arrivee: string
  sortiesUsine: MvtAnalyse[]
  retoursUsine: MvtAnalyse[]
  dechets: MvtAnalyse[]
  mvts: MvtAnalyse[]
}

// Un changement de lieu (stock → usine) d'une bobine, avec le poids qui a changé de lieu
type TransfertBobine = { mvt: MvtAnalyse; poids: number }

// Couleur et style d'affichage d'un item personnalisé (Administration > Items)
type ItemRegle = { id: number | string; nom: string; couleur?: string | null; style?: string | null }

const couleursDepuisItems = (items: ItemRegle[]): Record<string, string> =>
  Object.fromEntries(items.filter(i => i.couleur).map(i => [(i.nom || '').trim().toLowerCase(), i.couleur as string]))

const stylesDepuisItems = (items: ItemRegle[]): Record<string, string> =>
  Object.fromEntries(items.filter(i => i.style).map(i => [(i.nom || '').trim().toLowerCase(), i.style as string]))

// Morceau de libellé d'un groupe d'analyse ; rev = revêtement à colorer, dur = dureté à styler
type PartieLibelle = { t: string; rev?: string; dur?: string }
type GroupeAnalyse = { key: string; icone: string; label: string; sousTitre: string; parties: PartieLibelle[]; sousTitreParts: PartieLibelle[]; bobines: LigneAnalyse[] }

const LIBELLES_STATUT: Record<string, string> = { EN_STOCK: 'En stock', PARTIELLE: 'Partielle', VIDE: 'Vide', DECHET: 'Déchet' }
const LIBELLES_LIEU: Record<string, string> = { STOCK_PRINCIPAL: 'Stock', USINE: 'Usine', DECHET: 'Déchet' }

const dimensionReception = (r: BobineAnalyse['reception']) =>
  r.type_materiel === 'Fil' ? `Ø${r.diametre_fil ?? '?'}` : `${r.largeur_feuillard ?? '?'}x${r.longueur_feuillard ?? '?'}`

// Poids consommé par le client à chaque retour usine : différence entre le poids
// de la bobine au départ vers l'usine et le poids revenu. Renvoie id du mouvement
// de retour -> poids consommé (lecture seule, aucun impact sur les données).
function consommationsRetour(mvts: MvtAnalyse[], poidsInitial: number): Map<number, number> {
  const res = new Map<number, number>()
  let poidsCourant = poidsInitial
  let poidsDepartUsine: number | null = null
  for (const m of mvts) {
    const p = parseFloat(m.poids_mouvement)
    if (m.type_mouvement === 'SORTIE_USINE' || m.type_mouvement === 'TRANSFERT_VERS_USINE') {
      poidsDepartUsine = poidsCourant
    } else if (m.type_mouvement === 'RETOUR_USINE') {
      if (poidsDepartUsine !== null) res.set(m.id, Math.max(0, poidsDepartUsine - p))
      poidsCourant = p
      poidsDepartUsine = null
    } else if (m.type_mouvement === 'ENTREE_FOURNISSEUR') {
      poidsCourant = p
    } else if (m.type_mouvement === 'SORTIE_DECHET' || m.type_mouvement === 'TRANSFERT_VERS_DECHET') {
      poidsCourant = 0
    }
  }
  return res
}

// Export CSV direct depuis le navigateur (sans appel serveur)
function telechargerCSV(nomFichier: string, lignes: string[][]) {
  const csv = lignes.map(l => l.map(v => { const x = nombreCsv(v); return /['";\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x }).join(';')).join('\n')
  const BOM = '\uFEFF'
  const blob = new Blob([BOM + csv], { type: 'text/csv;charset=utf-8' })
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = nomFichier
  document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url)
}

// ================= COMPOSANT ITEMS (Externe) =================

function ItemsManager({ onItemsChange }: { onItemsChange: () => void }) {
  const [items, setItems] = useState<any[]>([])
  const [cat, setCat] = useState<'MATIERE' | 'DURETE' | 'REVETEMENT'>('MATIERE')
  const [nouveau, setNouveau] = useState('')
  const [nouvelleCouleur, setNouvelleCouleur] = useState('')
  const [edit, setEdit] = useState<any>(null)

  // Aperçu d'un item : couleur configurée (revêtement) sinon couleur par défaut, style (dureté)
  const couleurItem = (i: { nom: string; couleur?: string | null }) => {
    const hex = cat === 'REVETEMENT' ? (i.couleur || couleurRevetementDefaut(i.nom)) : null
    return hex ? { color: hex } : undefined
  }

  useEffect(() => {
    try { fetch(`/api/items?categorie=${cat}`).then(r => r.json()).then(setItems) } catch (e) { }
  }, [cat])

  const add = async () => {
    if (!nouveau.trim()) return
    try {
      const r = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categorie: cat, nom: nouveau.trim(), couleur: cat === 'REVETEMENT' ? (nouvelleCouleur || null) : null })
      })
      if (r.ok) {
        setNouveau(''); setNouvelleCouleur('')
        try { fetch(`/api/items?categorie=${cat}`).then(r => r.json()).then(setItems); onItemsChange() } catch (e) { }
      } else alert((await r.json()).error)
    } catch (e) { alert('❌') }
  }

  const upd = async (i: any, n: string) => {
    if (!n.trim()) return
    try {
      const r = await fetch('/api/items', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: i.id,
          nom: n.trim(),
          couleur: cat === 'REVETEMENT' ? (edit?.couleur || null) : null,
          style: cat === 'DURETE' ? (edit?.style || null) : null
        })
      })
      if (r.ok) {
        setEdit(null)
        try { fetch(`/api/items?categorie=${cat}`).then(r => r.json()).then(setItems); onItemsChange() } catch (e) { }
      } else alert((await r.json()).error)
    } catch (e) { alert('❌') }
  }

  const del = async (id: number) => {
    if (!confirm('Supprimer ?')) return
    try {
      await fetch(`/api/items?id=${id}`, { method: 'DELETE' })
      try { fetch(`/api/items?categorie=${cat}`).then(r => r.json()).then(setItems); onItemsChange() } catch (e) { }
    } catch (e) { alert('❌') }
  }

  const lab = { MATIERE: 'Matières', DURETE: 'Duretés', REVETEMENT: 'Revêtements' }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(['MATIERE', 'DURETE', 'REVETEMENT'] as const).map(c => (
          <button key={c} onClick={() => setCat(c)} className={`px-4 py-2 rounded-md ${cat === c ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}>{lab[c]}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={nouveau} onChange={e => setNouveau(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} className="flex-1 min-w-40 px-4 py-2 border rounded-md" placeholder={`Nouveau ${lab[cat].toLowerCase()}...`} />
        {cat === 'REVETEMENT' && (
          <>
            <select value={COULEURS_PROPOSEES.some(c => c.valeur === nouvelleCouleur) ? nouvelleCouleur : ''} onChange={e => setNouvelleCouleur(e.target.value)} className="px-3 py-2 border rounded-md text-sm">
              <option value="">Couleur par défaut</option>
              {COULEURS_PROPOSEES.map(c => (<option key={c.valeur} value={c.valeur}>{c.nom}</option>))}
            </select>
            <input type="color" value={nouvelleCouleur || '#000000'} onChange={e => setNouvelleCouleur(e.target.value)} className="h-10 w-12 border rounded-md" title="Couleur personnalisée" />
          </>
        )}
        <button onClick={add} className="bg-green-600 text-white px-4 py-2 rounded-md">➕ Ajouter</button>
      </div>
      {cat === 'REVETEMENT' && <p className="text-xs text-gray-500">{'Couleur du texte de ce revêtement dans les listes, l\'analyse, les étiquettes et l\'état du stock. Modifiable avec ✏️.'}</p>}
      {cat === 'DURETE' && <p className="text-xs text-gray-500">{'Style de cette dureté partout où elle apparaît. Modifiable avec ✏️ (cumulable).'}</p>}
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {items.length === 0 ? <p className="text-center py-4 text-gray-500">Aucun</p> : items.map(i => (
          <div key={i.id} className="flex items-center gap-2 p-2 border rounded-md">
            {edit?.id === i.id ? (
              <div className="flex flex-wrap items-center gap-2 w-full">
                <input value={edit.nom} onChange={e => setEdit({ ...edit, nom: e.target.value })} onKeyDown={e => e.key === 'Enter' && upd(i, edit.nom)} className="flex-1 min-w-40 px-3 py-1 border rounded-md" autoFocus />
                {cat === 'REVETEMENT' && (
                  <>
                    <select value={COULEURS_PROPOSEES.some(c => c.valeur === edit.couleur) ? edit.couleur : ''} onChange={e => setEdit({ ...edit, couleur: e.target.value })} className="px-2 py-1 border rounded-md text-sm">
                      <option value="">Couleur par défaut</option>
                      {COULEURS_PROPOSEES.map(c => (<option key={c.valeur} value={c.valeur}>{c.nom}</option>))}
                    </select>
                    <input type="color" value={edit.couleur || couleurRevetementDefaut(edit.nom) || '#000000'} onChange={e => setEdit({ ...edit, couleur: e.target.value })} className="h-8 w-10 border rounded-md" title="Couleur personnalisée" />
                  </>
                )}
                {cat === 'DURETE' && (
                  <div className="flex flex-wrap gap-2">
                    {STYLES_DURETE.map(s => (
                      <label key={s.token} className="flex items-center gap-1 text-xs border rounded-md px-2 py-1">
                        <input type="checkbox" checked={(edit.style || '').split(',').includes(s.token)} onChange={e => {
                          const tokens: string[] = String(edit.style || '').split(',').filter(Boolean)
                          const suivants = e.target.checked ? [...tokens, s.token] : tokens.filter(t => t !== s.token)
                          setEdit({ ...edit, style: suivants.join(',') })
                        }} />
                        <span className={s.classe}>{s.libelle}</span>
                      </label>
                    ))}
                  </div>
                )}
                <button onClick={() => upd(i, edit.nom)} className="bg-green-600 text-white px-3 py-1 rounded text-sm">✓</button>
                <button onClick={() => setEdit(null)} className="bg-gray-400 text-white px-3 py-1 rounded text-sm">✕</button>
              </div>
            ) : (
              <>
                <span className={`flex-1 font-medium ${classeStyleDurete(i.style)}`} style={couleurItem(i)}>{i.nom}</span>
                <button onClick={() => setEdit({ ...i })} className="bg-blue-600 text-white px-3 py-1 rounded text-sm">✏️</button>
                <button onClick={() => del(i.id)} className="bg-red-600 text-white px-3 py-1 rounded text-sm">🗑️</button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ================= COMPOSANT PRINCIPAL =================

export default function Home() {
  // --- Auth ---
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [currentUser, setCurrentUser] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [isSuper, setIsSuper] = useState(false)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')

  // --- Data ---
  const [bobines, setBobines] = useState<Bobine[]>([])
  const [currentPage, setCurrentPage] = useState<'home' | 'arrivage' | 'usine' | 'retour_usine' | 'retour' | 'etat' | 'autre' | 'analyse'>('home')

  // --- Wizard ---
  const [wizardStep, setWizardStep] = useState(1)
  const [receptionData, setReceptionData] = useState<ReceptionData>({
    code_fournisseur: '', num_commande: '', num_type_produit: '', type_materiel: 'Fil',
    matiere: '', durete: '', revetement: '', date_reception: new Date().toISOString().split('T')[0],
    nombre_bobines: 1, poids_bobines: []
  })

  // --- Actions ---
  const [showScan, setShowScan] = useState(false)
  const [selectedBobine, setSelectedBobine] = useState<Bobine | null>(null)
  const [numCommandeFabrication, setNumCommandeFabrication] = useState('')
  const [poidsRestant, setPoidsRestant] = useState('')

  // --- Etiquettes ---
  const [showEtiquette, setShowEtiquette] = useState(false)
  const [bobinesToPrint, setBobinesToPrint] = useState<Bobine[]>([])

  // --- Filtres & Admin ---
  const [moisConso, setMoisConso] = useState(3)
  const [commandeFilter, setCommandeFilter] = useState('')
  const [diametreFilter, setDiametreFilter] = useState<string>('')
  const [lotFilter, setLotFilter] = useState<string>('all')
  const [filtreDiametreUsine, setFiltreDiametreUsine] = useState<string>('')
  const [rechercheNomUsine, setRechercheNomUsine] = useState('')

  // --- Items & Backup ---
  const [itemsMatiere, setItemsMatiere] = useState<any[]>([])
  const [itemsDurete, setItemsDurete] = useState<any[]>([])
  const [itemsRev, setItemsRev] = useState<any[]>([])
  // Couleurs de revêtement et styles de dureté configurés (Administration > Items)
  const [couleursRev, setCouleursRev] = useState<Record<string, string>>({})
  const [stylesDurete, setStylesDurete] = useState<Record<string, string>>({})
  const [backupFile, setBackupFile] = useState<File | null>(null)

  // --- Lots ---
  const [showEditLot, setShowEditLot] = useState(false)
  const [lots, setLots] = useState<any[]>([])
  const [editingLot, setEditingLot] = useState<any>(null)

  // --- Users & History ---
  const [users, setUsers] = useState<any[]>([])
  const [editingUser, setEditingUser] = useState<any>(null)
  const [newUser, setNewUser] = useState({ login: '', password: '', isSuper: false, isAdmin: false })
  const [history, setHistory] = useState<any[]>([])
  // Historique des opérations (mouvements de bobines)
  const [operations, setOperations] = useState<Operation[]>([])
  const [chargementOperations, setChargementOperations] = useState(false)
  const [autreSection, setAutreSection] = useState<AutreSection>('actions')

  // --- EXPORT (pointages) ---
  const [exportDebut, setExportDebut] = useState('')
  const [exportFin, setExportFin] = useState('')
  const [exportBobine, setExportBobine] = useState('')
  const [exportType, setExportType] = useState('')
  const [showMouvementsProduit, setShowMouvementsProduit] = useState(false)
  const [mouvementsProduit, setMouvementsProduit] = useState<MouvementProduit[]>([])
  const [mouvementsProduitTitre, setMouvementsProduitTitre] = useState('')
  const [chargementMouvements, setChargementMouvements] = useState(false)

  // --- ANALYSE des mouvements ---
  const [analyseBobines, setAnalyseBobines] = useState<BobineAnalyse[]>([])
  const [chargementAnalyse, setChargementAnalyse] = useState(false)
  // Par défaut : analyse par produit (dimension / dureté / revêtement)
  const [groupeAnalyse, setGroupeAnalyse] = useState<'lot' | 'fournisseur' | 'diametre' | 'mouvements'>('diametre')
  const [bobineAnalyseDetail, setBobineAnalyseDetail] = useState<number | null>(null)
  // Sélection (filtres) de la page Analyse
  const [analyseLotSel, setAnalyseLotSel] = useState('')
  const [analyseFournSel, setAnalyseFournSel] = useState('')
  const [analyseDimSels, setAnalyseDimSels] = useState<string[]>([])
  const [analyseDureteSel, setAnalyseDureteSel] = useState('')
  const [analyseRevSel, setAnalyseRevSel] = useState('')
  const [rechercheCmdFab, setRechercheCmdFab] = useState('')
  const [analyseModeDetail, setAnalyseModeDetail] = useState(false)
  // Analyse par mouvements : période des transferts stock → usine
  const [mouvDebut, setMouvDebut] = useState('')
  const [mouvFin, setMouvFin] = useState('')
  const [mouvPreset, setMouvPreset] = useState<'tout' | '3m' | '6m' | '12m' | 'perso'>('tout')
  // Analyse par mouvements : filtres dureté / revêtement (sélection multiple)
  const [mouvDureteSels, setMouvDureteSels] = useState<string[]>([])
  const [mouvRevSels, setMouvRevSels] = useState<string[]>([])
  // Identité du site et base réellement utilisée (garde-fou anti-mélange des données)
  const [infoSite, setInfoSite] = useState<{ app: string, base: { code: string, conflit: boolean }, connexion: { hote: string, base: string }, stats: { bobines: number, receptions: number, mouvements: number, items: number, utilisateurs: number } } | null>(null)

  const scannerRef = useRef<Html5QrcodeScanner | null>(null)
  const getBaseUrl = () => typeof window !== 'undefined' ? window.location.origin : (URL_SITE || 'https://stock-bobines.vercel.app')

  // --- Effects ---
  useEffect(() => {
    const authData = localStorage.getItem('app_auth')
    if (authData) {
      try {
        const { user, date, isAdmin: admin = false, isSuper: superUser = false } = JSON.parse(authData)
        if (date === new Date().toDateString()) {
          setIsAuthenticated(true); setCurrentUser(user); setIsAdmin(admin); setIsSuper(superUser)
          fetch('/api/site').then(r => r.ok ? r.json() : null).then(d => { if (d) setInfoSite(d) }).catch(() => undefined)
          chargerBobines(); chargerItems()
          return
        }
      } catch (e) { localStorage.removeItem('app_auth') }
    }
  }, [])

  // --- Loaders ---
  const chargerInfoSite = async () => {
    try { const res = await fetch('/api/site'); if (res.ok) setInfoSite(await res.json()) } catch (e) { console.error(e) }
  }
  const chargerBobines = async () => { try { const res = await fetch('/api/bobines'); setBobines(await res.json()) } catch (e) { console.error(e) } }
  const chargerItems = async () => {
    try {
      const [m, d, r] = await Promise.all([
        fetch('/api/items?categorie=MATIERE'), fetch('/api/items?categorie=DURETE'), fetch('/api/items?categorie=REVETEMENT')
      ])
      const revs = await r.json() as ItemRegle[]
      const duretes = await d.json() as ItemRegle[]
      const nomsRev = new Set(revs.map(i => (i.nom || '').toLowerCase()))
      setItemsMatiere(await m.json()); setItemsDurete(duretes)
      setItemsRev([...revs, ...REVETEMENTS_BASE.filter(nom => !nomsRev.has(nom.toLowerCase())).map(nom => ({ id: `base-${nom}`, nom }))])
      setCouleursRev(couleursDepuisItems(revs))
      setStylesDurete(stylesDepuisItems(duretes))
    } catch (e) { console.error(e) }
  }
  // --- AFFICHAGE configurable des items (Administration > Items) ---
  const couleurRevItem = (nom?: string | null): CSSProperties | undefined => {
    const hex = couleursRev[(nom || '').trim().toLowerCase()] || couleurRevetementDefaut(nom)
    return hex ? { color: hex } : undefined
  }
  const classeDurete = (nom?: string | null) => classeStyleDurete(stylesDurete[(nom || '').trim().toLowerCase()])

  const chargerLots = async () => { try { const res = await fetch('/api/lots'); setLots(await res.json()) } catch (e) { } }
  const chargerUsers = async () => { try { const res = await fetch('/api/users'); setUsers(await res.json()) } catch (e) { } }
  const chargerHistory = async () => { try { const res = await fetch('/api/auth/history?limit=100'); setHistory(await res.json()) } catch (e) { } }
  const chargerOperations = async () => {
    setChargementOperations(true)
    try {
      const res = await fetch('/api/operations?limit=300')
      if (res.ok) setOperations(await res.json())
      else alert("❌ Erreur chargement des opérations")
    } catch { alert('❌ Erreur') } finally { setChargementOperations(false) }
  }
  const chargerAnalyse = async () => {
    setChargementAnalyse(true)
    try {
      const res = await fetch('/api/analyse')
      if (res.ok) setAnalyseBobines(await res.json())
      else alert("❌ Erreur chargement de l'analyse")
    } catch { alert('❌ Erreur') } finally { setChargementAnalyse(false) }
  }

  // --- Auth ---
  const handleAuth = async () => {
    if (!login.trim() || !password.trim()) return setAuthError('Veuillez remplir tous les champs')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login, password, appareil: navigator.userAgent || 'Navigateur inconnu' })
      })
      const data = await res.json()
      if (data.valid) {
        localStorage.setItem('app_auth', JSON.stringify({ user: data.user, date: new Date().toDateString(), isAdmin: data.isAdmin, isSuper: data.isSuper }))
        setIsAuthenticated(true); setCurrentUser(data.user); setIsAdmin(data.isAdmin); setIsSuper(data.isSuper)
        chargerBobines(); chargerItems(); chargerInfoSite()
      } else setAuthError(data.error || 'Erreur de connexion')
    } catch (e) { setAuthError('Erreur de connexion au serveur') }
  }

  const handleLogout = () => {
    localStorage.removeItem('app_auth')
    setIsAuthenticated(false); setCurrentUser(''); setIsAdmin(false); setIsSuper(false); setLogin(''); setPassword('')
  }

  // --- Garde-fou : base appartenant à un autre site ---
  const baseAutreSite = !!infoSite?.base.conflit
  const bandeauBase = baseAutreSite && (
    <div className="mb-4 bg-red-100 border-2 border-red-400 text-red-800 rounded-md p-3 text-sm">
      <p className="font-bold">⚠️ Base du site « {infoSite!.base.code} » — cette application est configurée pour « {infoSite!.app} ».</p>
      <p className="mt-1">Aucune saisie (arrivage, mouvement, item, utilisateur) ni réinitialisation n&apos;est acceptée sur cette base, pour ne pas mélanger les données. Corriger la variable <span className="font-mono">DATABASE_URL</span> de ce projet Vercel.</p>
    </div>
  )

  // --- Reset & Backup ---
  const handleReset = async () => {
    if (baseAutreSite) return alert('⛔ Base d\'un autre site : réinitialisation refusée.')
    if (!confirm('⚠️ Effacer TOUTES les données ? Cette action est irréversible !')) return
    try { await fetch('/api/reset', { method: 'POST' }); alert('✅ Base réinitialisée'); chargerBobines(); chargerItems() } catch (e) { alert('❌ Erreur') }
  }
  const handleExportBase = async () => {
    try {
      const res = await fetch('/api/backup/all'); if (!res.ok) throw new Error()
      const blob = await res.blob(); const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `backup_stock_bobines_${new Date().toISOString().split('T')[0]}.csv`
      document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url)
      alert('✅ Fichier CSV téléchargé')
    } catch (e) { alert('❌ Erreur export') }
  }
  const handleImportBase = async () => {
    if (baseAutreSite) return alert('⛔ Base d\'un autre site : import refusé.')
    if (!backupFile) return alert('⚠️ Sélectionnez un fichier CSV')
    if (!confirm('⚠️ Écraser toutes les données actuelles ?')) return
    try {
      const formData = new FormData(); formData.append('all', backupFile)
      const res = await fetch('/api/backup/import', { method: 'POST', body: formData })
      if (res.ok) { alert('✅ Restauré'); chargerBobines(); chargerItems(); setBackupFile(null) }
      else alert(`❌ ${(await res.json()).error}`)
    } catch (e) { alert('❌ Erreur import') }
  }

  // *** AJOUT DE LA FONCTION MANQUANTE ***
  const handleUpdateUser = async () => {
    if (!editingUser) return
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingUser)
      })
      if (res.ok) {
        setEditingUser(null)
        chargerUsers()
        alert('✅ Utilisateur mis à jour')
      } else {
        const error = await res.json()
        alert(`❌ ${error.error}`)
      }
    } catch (error) {
      alert('❌ Erreur')
    }
  }
  // ************************************

  // --- Wizard Logic ---
  const handleEtape1 = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const fd = new FormData(e.currentTarget)
    setReceptionData({ ...receptionData, code_fournisseur: (fd.get('code_fournisseur') as string).toUpperCase(), num_commande: fd.get('num_commande') as string, num_type_produit: fd.get('num_type_produit') as string }); setWizardStep(2)
  }
  const handleEtape2 = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const fd = new FormData(e.currentTarget); const nb = parseInt(fd.get('nombre_bobines') as string)
    if (!nb || nb < 1 || nb > MAX_BOBINES_PAR_LOT) return alert(`Le nombre de bobines doit être compris entre 1 et ${MAX_BOBINES_PAR_LOT}`)
    setReceptionData({ ...receptionData, type_materiel: fd.get('type_materiel') as string, diametre_fil: fd.get('diametre_fil') as string,
      longueur_feuillard: fd.get('longueur_feuillard') as string, largeur_feuillard: fd.get('largeur_feuillard') as string,
      matiere: fd.get('matiere') as string, durete: fd.get('durete') as string, revetement: fd.get('revetement') as string,
      date_reception: fd.get('date_reception') as string, nombre_bobines: nb, poids_bobines: new Array(nb).fill(0) }); setWizardStep(3)
  }
  const handlePoidsChange = (i: number, v: string) => { const p = [...receptionData.poids_bobines]; p[i] = parseFloat(v) || 0; setReceptionData({ ...receptionData, poids_bobines: p }) }
  const poidsTotal = receptionData.poids_bobines.reduce((a, b) => a + b, 0)

  const handleValiderReception = async () => {
    try {
      const res = await fetch('/api/receptions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...receptionData, utilisateur: currentUser }) })
      if (res.ok) {
        await res.json()
        const all = await fetch('/api/bobines').then(r => r.json())
        const lot = all.filter((b: Bobine) => b.reception.code_fournisseur === receptionData.code_fournisseur && b.reception.num_commande === receptionData.num_commande.padStart(2, '0') && b.reception.num_type_produit === receptionData.num_type_produit.padStart(2, '0'))
        if (confirm('Voulez-vous imprimer les étiquettes ?')) { setBobinesToPrint(lot); setShowEtiquette(true) } else { setCurrentPage('autre'); setAutreSection('actions'); setWizardStep(1) }
        chargerBobines()
      } else alert(`❌ ${(await res.json()).error}`)
    } catch (e) { alert('❌ Erreur') }
  }

  // --- Scanner ---
  const startScanner = () => {
    setShowScan(true)
    setTimeout(() => {
      const scanner = new Html5QrcodeScanner("reader", { qrbox: { width: 250, height: 250 }, fps: 5 }, false)
      scanner.render(decoded => { const b = bobines.find(b => b.code_bobine === decoded.toUpperCase()); if (b) { setSelectedBobine(b); setShowScan(false); scanner.clear() } else alert('❌ Bobine non trouvée') }, () => { })
      scannerRef.current = scanner
    }, 100)
  }

  // --- Actions Bobines ---
  const handleVersUsine = async () => {
    if (!selectedBobine) return; if (selectedBobine.lieu === 'USINE') return alert('⚠️ Déjà en usine')
    try {
      const res = await fetch('/api/mouvements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code_bobine: selectedBobine.code_bobine, type_mouvement: 'TRANSFERT_VERS_USINE', poids_mouvement: 0, num_commande_fabrication: numCommandeFabrication, utilisateur: currentUser }) })
      if (res.ok) { alert('✅ Transférée'); setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null); setNumCommandeFabrication(''); chargerBobines() }
    } catch (e) { alert('❌ Erreur') }
  }

  const handleRetourUsine = async () => {
    if (!selectedBobine) return; if (selectedBobine.lieu !== 'USINE') return alert('⚠️ Pas en usine')
    const p = parseFloat(poidsRestant)
    if (p === 0) { if (!confirm('Bobine terminée ? Sera sortie du stock.')) return }
    else if (isNaN(p) || p < 0) return alert('Poids invalide')
    else if (p > parseFloat(selectedBobine.poids_initial)) return alert('Poids > initial')
    try {
      const res = await fetch('/api/mouvements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code_bobine: selectedBobine.code_bobine, type_mouvement: 'RETOUR_USINE', poids_mouvement: p, lieu_destination: 'STOCK_PRINCIPAL', utilisateur: currentUser }) })
      if (res.ok) { alert(p === 0 ? '✅ Terminée' : '✅ Retournée'); setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null); setPoidsRestant(''); chargerBobines() }
    } catch (e) { alert('❌ Erreur') }
  }

  const handleRetourDechet = async () => {
    if (!selectedBobine) return
    try {
      const res = await fetch('/api/mouvements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code_bobine: selectedBobine.code_bobine, type_mouvement: 'SORTIE_DECHET', poids_mouvement: parseFloat(selectedBobine.poids_actuel), utilisateur: currentUser }) })
      if (res.ok) { alert('✅ Rebut'); setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null); chargerBobines() }
    } catch (e) { alert('❌ Erreur') }
  }

  // --- Lots ---
  const lotsDisponibles = bobines.reduce((acc, b) => {
    const k = `${b.reception.code_fournisseur}-${b.reception.num_commande}-${b.reception.num_type_produit}`
    if (!acc[k]) acc[k] = { id: k, code_fournisseur: b.reception.code_fournisseur, num_commande: b.reception.num_commande, num_type_produit: b.reception.num_type_produit, nom: `${b.reception.code_fournisseur}${b.reception.num_commande}${b.reception.num_type_produit}`, nb_bobines: 0 }
    acc[k].nb_bobines++; return acc
  }, {} as Record<string, any>)

  const handleImprimerLot = (k: string) => {
    const lot = lotsDisponibles[k]; setBobinesToPrint(bobines.filter(b => b.reception.code_fournisseur === lot.code_fournisseur && b.reception.num_commande === lot.num_commande && b.reception.num_type_produit === lot.num_type_produit)); setShowEtiquette(true)
  }

  const imprimerEtiquettesLot = (l: any) => {
    const lot = bobines.filter(b => b.reception.code_fournisseur === l.code_fournisseur && b.reception.num_commande === l.num_commande && b.reception.num_type_produit === l.num_type_produit)
    if (!lot.length) return alert('❌ Aucune bobine chargée pour ce lot : rechargez la page')
    setBobinesToPrint(lot); setShowEtiquette(true)
  }

  const handleEditLot = async (lotId: number) => {
    try {
      const res = await fetch(`/api/lots/${lotId}`)
      const data = await res.json()
      setEditingLot(data)
      setShowEditLot(true)
    } catch (error) { alert('❌ Erreur de chargement du lot') }
  }

  const exporterCSV = (type: string) => {
    const url = type === 'stock' ? '/api/export/stock' : type === 'consommation' ? `/api/export/consommation?mois=${moisConso}` : `/api/export/mouvements${commandeFilter ? `?commande=${commandeFilter}` : ''}`
    window.open(url, '_blank')
  }

  // --- État : voir les mouvements d'un produit ---
  const voirMouvementsProduit = async (produit: { dimension: string, durete: string, revetement: string }) => {
    setMouvementsProduitTitre(`${produit.dimension} · ${produit.durete} · ${produit.revetement}`)
    setShowMouvementsProduit(true)
    setChargementMouvements(true)
    setMouvementsProduit([])
    try {
      const res = await fetch(`/api/etat/mouvements?dimension=${encodeURIComponent(produit.dimension)}&durete=${encodeURIComponent(produit.durete)}&revetement=${encodeURIComponent(produit.revetement)}`)
      if (res.ok) setMouvementsProduit(await res.json())
      else alert('❌ Erreur chargement des mouvements')
    } catch (e) { alert('❌ Erreur') } finally { setChargementMouvements(false) }
  }
  const fermerMouvementsProduit = () => { setShowMouvementsProduit(false); setMouvementsProduit([]); setMouvementsProduitTitre('') }

  // --- Diamètres disponibles (Global) ---
  const diametresDisponibles = useMemo(() => {
    return Array.from(new Set(
      bobines
        .filter(b => b.lieu === 'STOCK_PRINCIPAL' && b.reception.type_materiel === 'Fil' && b.reception.diametre_fil)
        .map(b => parseFloat(b.reception.diametre_fil!))
    )).sort((a, b) => a - b)
  }, [bobines])  // --- EXPORT : filtrage des pointages (côté client, lecture seule) ---
  const pointagesFiltres = useMemo(() => {
    return bobines
      .flatMap(b => b.mouvements?.map(m => ({ ...m, bobine: b })) || [])
      .filter(pt => {
        if (exportDebut || exportFin) {
          const d = new Date(pt.date_mouvement)
          if (exportDebut && d < new Date(exportDebut + 'T00:00:00')) return false
          if (exportFin && d > new Date(exportFin + 'T23:59:59')) return false
        }
        if (exportBobine && !pt.bobine.code_bobine.toLowerCase().includes(exportBobine.toLowerCase())) return false
        if (exportType && pt.type_mouvement !== exportType) return false
        return true
      })
      .sort((a, b) => new Date(a.date_mouvement).getTime() - new Date(b.date_mouvement).getTime())
  }, [bobines, exportDebut, exportFin, exportBobine, exportType])

  // --- EXPORT : génération CSV des pointages filtrés ---
  const handleExportPointages = () => {
    const fmtD = (v: string) => new Date(v).toLocaleDateString('fr-FR')
    const fmtH = (v: string) => new Date(v).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    const lignes: string[][] = [
      ['Date', 'Heure', 'Code Bobine', 'Lot', 'Type de pointage', 'Poids pointé (kg)', 'Dimension', 'Matière', 'Dureté', 'Revêtement', 'Fournisseur', 'N° commande', 'Type produit', 'N° commande fabrication', 'Lieu', 'Client', 'N° commande client', 'Note']
    ]
    for (const pt of pointagesFiltres) {
      const b = pt.bobine
      const r = b.reception
      lignes.push([
        fmtD(pt.date_mouvement),
        fmtH(pt.date_mouvement),
        b.code_bobine,
        `${r.code_fournisseur}${r.num_commande}${r.num_type_produit}`,
        LABELS_TYPE_MOUVEMENT[pt.type_mouvement] || pt.type_mouvement,
        String(pt.poids_mouvement),
        r.type_materiel === 'Fil' ? `Ø${r.diametre_fil}` : `${r.largeur_feuillard}x${r.longueur_feuillard}`,
        r.matiere,
        r.durete,
        r.revetement,
        r.code_fournisseur,
        r.num_commande,
        r.num_type_produit,
        b.num_commande_fabrication || '',
        pt.lieu_destination || b.lieu,
        pt.client || '',
        pt.n_commande_client || '',
        pt.texte_libre || ''
      ])
    }
    telechargerCSV(`pointages_bobines_${new Date().toISOString().split('T')[0]}.csv`, lignes)
    alert(`✅ ${pointagesFiltres.length} pointage(s) exporté(s)`)
  }

  // --- Memoized Etat ---
  const etatFiltre = useMemo(() => {
    let filtered = bobines.filter(b => b.lieu === 'STOCK_PRINCIPAL')
    if (lotFilter !== 'all') {
      const [f, c, t] = lotFilter.split('-')
      filtered = filtered.filter(b => b.reception.code_fournisseur === f && b.reception.num_commande === c && b.reception.num_type_produit === t)
    }
    if (diametreFilter) {
      filtered = filtered.filter(b => b.reception.diametre_fil?.toString() === diametreFilter)
    }

    const getDiam = (dim: string) => {
      const m = dim.match(/Ø?([\d.]+)/)
      return m ? parseFloat(m[1]) : 9999
    }

    const grouped = filtered.reduce((acc, b) => {
      const dim = b.reception.type_materiel === 'Fil' ? `Ø${b.reception.diametre_fil}` : `${b.reception.largeur_feuillard}x${b.reception.longueur_feuillard}`
      const key = `${dim}-${b.reception.durete}-${b.reception.revetement}`
      if (!acc[key]) acc[key] = { dimension: dim, durete: b.reception.durete, revetement: b.reception.revetement, nb: 0, poids: 0 }
      acc[key].nb++; acc[key].poids += parseFloat(b.poids_actuel); return acc
    }, {} as Record<string, { dimension: string, durete: string, revetement: string, nb: number, poids: number }>)

    return Object.values(grouped).sort((a, b) => getDiam(a.dimension) - getDiam(b.dimension))
  }, [bobines, lotFilter, diametreFilter])

  const totalPoidsEtat = etatFiltre.reduce((s, i) => s + i.poids, 0)
  const totalNbEtat = etatFiltre.reduce((s, i) => s + i.nb, 0)

  // --- ANALYSE : extraction des événements par bobine ---
  const fmtDateAnalyse = (v: string) => new Date(v).toLocaleDateString('fr-FR')

  // --- ANALYSE par mouvements : période (transferts stock → usine) ---
  const appliquerPresetMouv = (p: 'tout' | '3m' | '6m' | '12m') => {
    setMouvPreset(p)
    if (p === 'tout') { setMouvDebut(''); setMouvFin(''); return }
    setMouvDebut(jourIlYaMois(p === '3m' ? 3 : p === '6m' ? 6 : 12))
    setMouvFin(isoJour(new Date()))
  }
  const libellePeriodeMouv = () => libellePeriode(mouvDebut, mouvFin)

  const lignesAnalyse: LigneAnalyse[] = useMemo(() => {
    return analyseBobines.map(b => {
      const mvts = b.mouvements || []
      return {
        id: b.id,
        code: b.code_bobine,
        lot: `${b.reception.code_fournisseur}${b.reception.num_commande}${b.reception.num_type_produit}`,
        fournisseur: b.reception.code_fournisseur,
        numCommande: b.reception.num_commande,
        typeProduit: b.reception.num_type_produit,
        dimension: dimensionReception(b.reception),
        matiere: b.reception.matiere,
        durete: b.reception.durete,
        revetement: b.reception.revetement,
        dateReception: b.reception.date_reception,
        poidsInitial: parseFloat(b.poids_initial),
        poidsActuel: parseFloat(b.poids_actuel),
        statut: b.statut,
        lieu: b.lieu,
        numCmdFab: b.num_commande_fabrication,
        arrivee: mvts.find(m => m.type_mouvement === 'ENTREE_FOURNISSEUR')?.date_mouvement || b.reception.date_reception,
        sortiesUsine: mvts.filter(m => m.type_mouvement === 'SORTIE_USINE' || m.type_mouvement === 'TRANSFERT_VERS_USINE'),
        retoursUsine: mvts.filter(m => m.type_mouvement === 'RETOUR_USINE'),
        dechets: mvts.filter(m => m.type_mouvement === 'SORTIE_DECHET' || m.type_mouvement === 'TRANSFERT_VERS_DECHET'),
        mvts
      }
    })
  }, [analyseBobines])

  // --- ANALYSE : options de sélection (lots, fournisseurs, dimensions, duretés, revêtements) ---
  const analyseOptions = useMemo(() => {
    const lots = new Map<string, string>()
    const fourns = new Map<string, string>()
    const dims = new Set<string>()
    const duretes = new Set<string>()
    const revs = new Set<string>()
    for (const l of lignesAnalyse) {
      const k = `${l.fournisseur}-${l.numCommande}-${l.typeProduit}`
      if (!lots.has(k)) lots.set(k, `Lot ${l.lot} · ${l.matiere} · Reçu le ${fmtDateAnalyse(l.dateReception)}`)
      if (!fourns.has(l.fournisseur)) fourns.set(l.fournisseur, l.fournisseur)
      dims.add(l.dimension)
      duretes.add(l.durete)
      revs.add(l.revetement)
    }
    const numOf = (dim: string) => { const m = dim.match(/Ø?([\d.]+)/); return m ? parseFloat(m[1]) : 9999 }
    return {
      lots: Array.from(lots.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      fournisseurs: Array.from(fourns.keys()).sort(),
      dimensions: Array.from(dims).sort((a, b) => numOf(a) - numOf(b) || a.localeCompare(b)),
      duretes: Array.from(duretes).sort(),
      revetements: Array.from(revs).sort(),
      cmdFabs: Array.from(new Set(lignesAnalyse.map(l => (l.numCmdFab || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
    }
  }, [lignesAnalyse])

  // --- ANALYSE : sous-ensembles après application des sélections ---
  const analyseFiltrees = useMemo(() => {
    let res = lignesAnalyse
    if (analyseLotSel) res = res.filter(l => `${l.fournisseur}-${l.numCommande}-${l.typeProduit}` === analyseLotSel)
    if (analyseFournSel) res = res.filter(l => l.fournisseur === analyseFournSel)
    if (analyseDimSels.length) res = res.filter(l => analyseDimSels.includes(l.dimension))
    if (analyseDureteSel) res = res.filter(l => l.durete === analyseDureteSel)
    if (analyseRevSel) res = res.filter(l => l.revetement === analyseRevSel)
    if (mouvDureteSels.length) res = res.filter(l => mouvDureteSels.includes(l.durete))
    if (mouvRevSels.length) res = res.filter(l => mouvRevSels.includes(l.revetement))
    return res
  }, [lignesAnalyse, analyseLotSel, analyseFournSel, analyseDimSels, analyseDureteSel, analyseRevSel, mouvDureteSels, mouvRevSels])

  // --- ANALYSE par mouvements : transferts stock → usine de la période choisie ---
  const analyseTransfers = useMemo(() => {
    const map = new Map<number, { transferts: TransfertBobine[]; poids: number; retours: MvtAnalyse[]; poidsRetours: number; poidsNet: number }>()
    for (const l of lignesAnalyse) {
      // Le poids qui change de lieu est reconstitué depuis l'historique (les sorties vers
      // l'usine ne portent pas de poids) puis limité à la période choisie
      const poidsParMouvement = poidsLorsMouvements(l.mvts, l.poidsInitial)
      const transferts: TransfertBobine[] = l.mvts
        .map((m, i) => ({ mvt: m, poids: poidsParMouvement.get(i) ?? 0 }))
        .filter(t => versUsine(t.mvt.type_mouvement) && dansPeriode(t.mvt.date_mouvement, mouvDebut, mouvFin))
      const retours = mouvementsPeriode(l.retoursUsine, mouvDebut, mouvFin)
      // Poids affiché = poids net qui a quitté le stock : sorties vers l'usine − retours vers le stock
      const poidsSorties = transferts.reduce((s, t) => s + t.poids, 0)
      const poidsRetours = poidsMouvements(retours)
      map.set(l.id, { transferts, poids: poidsSorties, retours, poidsRetours, poidsNet: poidsNet(poidsSorties, poidsRetours) })
    }
    return map
  }, [lignesAnalyse, mouvDebut, mouvFin])

  // Transferts / retours affichés pour une bobine : ceux de la période en mode mouvements,
  // sinon l'historique complet
  const transfertsAffiches = (l: LigneAnalyse): TransfertBobine[] => groupeAnalyse === 'mouvements'
    ? (analyseTransfers.get(l.id)?.transferts ?? [])
    : l.sortiesUsine.map(m => ({ mvt: m, poids: poidsMouvements([m]) }))
  const retoursAffiches = (l: LigneAnalyse) => groupeAnalyse === 'mouvements' ? (analyseTransfers.get(l.id)?.retours ?? []) : l.retoursUsine

  // Poids actuellement en stock : le poids de la bobine si elle est au stock principal,
  // 0 si elle est partie à l'usine (ou en déchet) — soit poids de départ − poids usine
  const poidsEnStock = (l: LigneAnalyse) => l.lieu === 'STOCK_PRINCIPAL' ? l.poidsActuel : 0
  // Affichage : un tiret discret plutôt que 0.00 pour ne voir que les poids réellement en stock
  const affichagePoidsEnStock = (l: LigneAnalyse) => poidsEnStock(l) === 0
    ? <span className="text-gray-300">-</span>
    : poidsEnStock(l).toFixed(2)

  // Poids réellement sorti vers l'usine : les sorties ne portent pas de poids, on le reconstitue
  const poidsSortisUsine = (l: LigneAnalyse) => {
    const poids = poidsLorsMouvements(l.mvts, l.poidsInitial)
    return l.mvts.reduce((s, m, i) => versUsine(m.type_mouvement) ? s + (poids.get(i) ?? 0) : s, 0)
  }
  // Poids resté à l'usine : poids initial − poids du dernier retour (96 partis, 33 revenus → 63)
  const poidsResteUsineBobine = (l: LigneAnalyse) => poidsResteUsine(l.mvts, l.poidsInitial)

  // Duretés / revêtements proposés restreints à la dimension choisie (comme l'État du stock)
  const analyseDuretesDispo = useMemo(() => Array.from(new Set(lignesAnalyse.filter(l => !analyseDimSels.length || analyseDimSels.includes(l.dimension)).map(l => l.durete))).sort(), [lignesAnalyse, analyseDimSels])
  const analyseRevsDispo = useMemo(() => Array.from(new Set(lignesAnalyse.filter(l => (!analyseDimSels.length || analyseDimSels.includes(l.dimension)) && (!analyseDureteSel || l.durete === analyseDureteSel)).map(l => l.revetement))).sort(), [lignesAnalyse, analyseDimSels, analyseDureteSel])

  // --- ANALYSE : recherche par n° de commande fabrication ---
  const resultatsCmdFab = useMemo(() => {
    const q = rechercheCmdFab.trim().toUpperCase()
    if (!q) return null
    return lignesAnalyse
      .filter(l => (l.numCmdFab || '').toUpperCase().includes(q))
      .sort((a, b) => a.code.localeCompare(b.code))
  }, [lignesAnalyse, rechercheCmdFab])

  // Résumé de la recherche cmd fab : regroupement par n° de commande fabrication
  const resumeCmdFab = useMemo(() => {
    if (!resultatsCmdFab) return []
    const m = new Map<string, LigneAnalyse[]>()
    for (const l of resultatsCmdFab) {
      const k = l.numCmdFab || '(sans n°)'
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(l)
    }
    return Array.from(m.entries()).map(([cmd, bobines]) => ({
      cmd,
      nb: bobines.length,
      pInit: bobines.reduce((s, l) => s + l.poidsInitial, 0),
      pActuel: bobines.reduce((s, l) => s + l.poidsActuel, 0),
      enStock: bobines.filter(l => l.lieu === 'STOCK_PRINCIPAL').length,
      sorties: bobines.reduce((s, l) => s + l.sortiesUsine.length, 0)
    })).sort((a, b) => a.cmd.localeCompare(b.cmd, 'fr', { numeric: true }))
  }, [resultatsCmdFab])

  // Description textuelle de la sélection active (pour les exports CSV)
  const analysePeriodeActive = () => {
    const parts: string[] = []
    if (analyseLotSel) parts.push(`Lot ${analyseLotSel}`)
    if (analyseFournSel) parts.push(`Fournisseur ${analyseFournSel}`)
    if (analyseDimSels.length) parts.push(`Dimension ${analyseDimSels.join(', ')}`)
    if (analyseDureteSel) parts.push(`Dureté ${analyseDureteSel}`)
    if (analyseRevSel) parts.push(`Revêtement ${analyseRevSel}`)
    if (mouvDureteSels.length) parts.push(`Duretés ${mouvDureteSels.join(', ')}`)
    if (mouvRevSels.length) parts.push(`Revêtements ${mouvRevSels.join(', ')}`)
    if (groupeAnalyse === 'mouvements' && (mouvDebut || mouvFin)) parts.push(`Période ${mouvDebut ? fmtDateAnalyse(mouvDebut) : 'origine'} → ${mouvFin ? fmtDateAnalyse(mouvFin) : 'aujourd\'hui'}`)
    return parts.join(' + ')
  }

  // --- ANALYSE : regroupement lot / fournisseur / diamètre ---
  const analyseGroupes: GroupeAnalyse[] = useMemo(() => {
    const numOf = (dim: string) => { const m = dim.match(/Ø?([\d.]+)/); return m ? parseFloat(m[1]) : 9999 }
    const groupes = new Map<string, GroupeAnalyse>()
    for (const l of analyseFiltrees) {
      // Mode mouvements : seules les bobines ayant changé de lieu (stock → usine) sur la période
      if (groupeAnalyse === 'mouvements' && !analyseTransfers.get(l.id)?.transferts.length) continue
      let key = '', icone = '📦', label = ''
      let parties: PartieLibelle[] = []
      if (groupeAnalyse === 'lot') {
        key = `${l.fournisseur}-${l.numCommande}-${l.typeProduit}`
        label = `Lot ${l.lot}`
        parties = [{ t: l.dimension }, { t: l.revetement, rev: l.revetement }, { t: l.durete, dur: l.durete }]
      } else if (groupeAnalyse === 'mouvements') {
        key = `${l.dimension} · ${l.durete} · ${l.revetement}`
        icone = '🔄'
        label = ''
        parties = [{ t: l.dimension }, { t: l.durete, dur: l.durete }, { t: l.revetement, rev: l.revetement }]
      } else if (groupeAnalyse === 'fournisseur') {
        key = l.fournisseur
        icone = '🏭'; label = l.fournisseur
      } else {
        key = l.dimension
        icone = '📏'; label = l.dimension
        // Dimension(s) choisie(s) : une ligne par couple Ø · dureté · revêtement
        if (analyseDimSels.length) {
          key = `${l.dimension} · ${l.durete} · ${l.revetement}`
          label = ''
          parties = [{ t: l.dimension }, { t: l.durete, dur: l.durete }, { t: l.revetement, rev: l.revetement }]
        }
      }
      let g = groupes.get(key)
      if (!g) { g = { key, icone, label, sousTitre: '', parties, sousTitreParts: [], bobines: [] }; groupes.set(key, g) }
      g.bobines.push(l)
    }
    const res = Array.from(groupes.values())
    for (const g of res) {
      g.bobines.sort((a, b) => a.code.localeCompare(b.code))
      if (groupeAnalyse === 'lot') {
        const l = g.bobines[0]
        if (l) {
          g.sousTitre = `Fournisseur ${l.fournisseur} · Reçu le ${fmtDateAnalyse(l.dateReception)} · ${l.matiere} · ${l.durete} · ${l.revetement}`
          g.sousTitreParts = [{ t: `Fournisseur ${l.fournisseur}` }, { t: `Reçu le ${fmtDateAnalyse(l.dateReception)}` }, { t: l.matiere }, { t: l.durete, dur: l.durete }, { t: l.revetement, rev: l.revetement }]
        }
      } else if (groupeAnalyse === 'mouvements') {
        const nbTransf = g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.transferts.length || 0), 0)
        const nbRet = g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.retours.length || 0), 0)
        g.sousTitre = `${g.bobines.length} bobine(s) · ${nbTransf} transfert(s) · ${nbRet} retour(s) · ${libellePeriode(mouvDebut, mouvFin)}`
      } else if (groupeAnalyse === 'fournisseur') {
        g.sousTitre = `${new Set(g.bobines.map(b => b.lot)).size} lot(s)`
      } else {
        g.sousTitre = g.key.startsWith('Ø') ? 'Diamètre fil' : 'Feuillard'
        if (analyseDimSels.length) g.sousTitre = `${g.bobines.length} bobine(s) dans cette dureté et revêtement`
      }
    }
    // Tri : par poids net transféré (sorties − retours) décroissant en mode mouvements, sinon comme avant
    const poidsGroupe = (g: GroupeAnalyse) => g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.poidsNet || 0), 0)
    res.sort((a, b) => {
      if (groupeAnalyse === 'mouvements') return poidsGroupe(b) - poidsGroupe(a) || a.key.localeCompare(b.key)
      return groupeAnalyse === 'diametre' ? (numOf(a.key) - numOf(b.key) || a.key.localeCompare(b.key)) : a.key.localeCompare(b.key)
    })
    return res
  }, [analyseFiltrees, groupeAnalyse, analyseDimSels, analyseTransfers, mouvDebut, mouvFin])

  // --- ANALYSE : totaux (sur le sous-ensemble filtré) ---
  const analyseTotal = useMemo(() => {
    let poidsInitial = 0, poidsStock = 0, poidsUsine = 0, nbSorties = 0, nbRetours = 0, nbRebuts = 0
    for (const l of analyseFiltrees) {
      poidsInitial += l.poidsInitial
      if (l.lieu === 'STOCK_PRINCIPAL') poidsStock += l.poidsActuel
      if (l.lieu === 'USINE') poidsUsine += poidsResteUsine(l.mvts, l.poidsInitial)
      nbSorties += l.sortiesUsine.length
      nbRetours += l.retoursUsine.length
      if (l.dechets.length > 0) nbRebuts++
    }
    return { nbBobines: analyseFiltrees.length, poidsInitial, poidsStock, poidsUsine, nbSorties, nbRetours, nbRebuts }
  }, [analyseFiltrees])

  // --- ANALYSE par mouvements : totaux de la période choisie ---
  // Même périmètre que les groupes affichés : bobines ayant changé de lieu vers l'usine sur la période
  const analyseTotalTransfers = useMemo(() => {
    let poidsTransferts = 0, nbTransferts = 0, poidsRetours = 0, nbRetours = 0, nbBobines = 0
    for (const l of analyseFiltrees) {
      const t = analyseTransfers.get(l.id)
      if (!t || !t.transferts.length) continue
      nbBobines++
      poidsTransferts += t.poids; nbTransferts += t.transferts.length
      poidsRetours += t.poidsRetours; nbRetours += t.retours.length
    }
    return { poidsTransferts, poidsRetours, nbTransferts, nbRetours, nbBobines, poidsNet: poidsNet(poidsTransferts, poidsRetours) }
  }, [analyseFiltrees, analyseTransfers])

  // --- ANALYSE : exports CSV ---
  const handleExportAnalyseSynthese = () => {
    const lignes: string[][] = [
      [`Analyse des mouvements — exporté le ${fmtDateAnalyse(new Date().toISOString())}${analysePeriodeActive() ? ` — Sélection : ${analysePeriodeActive()}` : ''}`],
      ['Groupe', 'Cmd fab (recherche)', 'Lot', 'Fournisseur', 'N° commande', 'Type produit', 'Dimension', 'Code bobine', 'Poids initial (kg)', 'Date arrivée', 'Nb sorties usine', 'Dates sorties usine', 'Nb transferts stock→usine', 'Sorties stock→usine période (kg)', 'Retours période (kg)', 'Net stock→usine période (kg)', 'Transferts stock→usine (date + poids kg)', 'Nb retours usine', 'Retours usine (date + poids kg)', 'Date mise en déchet', 'Poids actuel (kg)', 'Statut', 'Lieu actuel', 'N° commande fabrication', 'Matière', 'Dureté', 'Revêtement']
    ]
    for (const g of analyseGroupes) {
      for (const l of g.bobines) {
        const tr = analyseTransfers.get(l.id)
        lignes.push([
          g.label,
          rechercheCmdFab.trim().toUpperCase(),
          l.lot,
          l.fournisseur,
          l.numCommande,
          l.typeProduit,
          l.dimension,
          l.code,
          l.poidsInitial.toFixed(2),
          fmtDateAnalyse(l.arrivee),
          String(l.sortiesUsine.length),
          l.sortiesUsine.map(m => fmtDateAnalyse(m.date_mouvement)).join(' + '),
          String(tr?.transferts.length ?? 0),
          (tr?.poids ?? 0).toFixed(2),
          (tr?.poidsRetours ?? 0).toFixed(2),
          (tr?.poidsNet ?? 0).toFixed(2),
          (tr?.transferts ?? []).map(t => `${fmtDateAnalyse(t.mvt.date_mouvement)} (${t.poids.toFixed(2)} kg)`).join(' + '),
          String(l.retoursUsine.length),
          l.retoursUsine.map(m => `${fmtDateAnalyse(m.date_mouvement)} (${parseFloat(m.poids_mouvement).toFixed(2)} kg)`).join(' + '),
          l.dechets.map(m => fmtDateAnalyse(m.date_mouvement)).join(' + '),
          l.poidsActuel.toFixed(2),
          LIBELLES_STATUT[l.statut] || l.statut,
          LIBELLES_LIEU[l.lieu] || l.lieu,
          l.numCmdFab || '',
          l.matiere,
          l.durete,
          l.revetement
        ])
      }
    }
    telechargerCSV(`analyse_bobines_par_${groupeAnalyse}${analysePeriodeActive() ? '_' + analysePeriodeActive().replace(/[^A-Za-z0-9]+/g, '-') : ''}_${new Date().toISOString().split('T')[0]}.csv`, lignes)
  }

  const handleExportAnalyseDetail = () => {
    const lignes: string[][] = [
      [`Analyse des mouvements — exporté le ${fmtDateAnalyse(new Date().toISOString())}${analysePeriodeActive() ? ` — Sélection : ${analysePeriodeActive()}` : ''}`],
      ['Date', 'Heure', 'Groupe', 'Lot', 'Fournisseur', 'Dimension', 'Code bobine', 'Type de pointage', 'Poids pointé (kg)', 'Lieu', 'N° commande fabrication', 'Cmd fab (recherche)', 'Client', 'N° commande client', 'Note']
    ]
    for (const g of analyseGroupes) {
      for (const l of g.bobines) {
        for (const m of l.mvts) {
          lignes.push([
            fmtDateAnalyse(m.date_mouvement),
            new Date(m.date_mouvement).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
            g.label,
            l.lot,
            l.fournisseur,
            l.dimension,
            l.code,
            LABELS_TYPE_MOUVEMENT[m.type_mouvement] || m.type_mouvement,
            parseFloat(m.poids_mouvement).toFixed(2),
            m.lieu_destination || '',
            l.numCmdFab || '',
            rechercheCmdFab.trim().toUpperCase(),
            m.client || '',
            m.n_commande_client || '',
            m.texte_libre || ''
          ])
        }
      }
    }
    telechargerCSV(`analyse_bobines_mouvements${analysePeriodeActive() ? '_' + analysePeriodeActive().replace(/[^A-Za-z0-9]+/g, '-') : ''}_${new Date().toISOString().split('T')[0]}.csv`, lignes)
  }

  // Export « états » : 1 ligne par bobine, triée cmd fab → client → date d'arrivée
  // pour retrouver et additionner facilement les poids par commande, client ou date
  const handleExportEtats = () => {
    const dernierAvecClient = (l: LigneAnalyse): MvtAnalyse | null => {
      for (let i = l.mvts.length - 1; i >= 0; i--) {
        const m = l.mvts[i]
        if (m.client || m.n_commande_client) return m
      }
      return null
    }
    const lignes: string[][] = [
      [`États du stock — ${SITE.code} — exporté le ${fmtDateAnalyse(new Date().toISOString())}${analysePeriodeActive() ? ` — Sélection : ${analysePeriodeActive()}` : ''}`],
      ['Code bobine', 'Cmd fab', 'Client', 'N° cmd client', 'Date arrivée', 'Date réception', 'Lot', 'Fournisseur', 'N° commande', 'Type produit', 'Dimension', 'Matière', 'Dureté', 'Revêtement', 'Poids initial (kg)', 'Poids en stock (kg)', 'Reste usine (kg)', 'Statut', 'Lieu', 'Nb sorties usine', 'Poids sorties (kg)', 'Nb retours usine', 'Poids retours (kg)', 'Net sorties (kg)', 'Dernier mouvement']
    ]
    const etats = analyseFiltrees.map(l => {
      const m = dernierAvecClient(l)
      const pRetours = poidsMouvements(l.retoursUsine)
      return {
        l,
        client: m?.client || '',
        numClient: m?.n_commande_client || '',
        pSorties: poidsSortisUsine(l),
        pRetours,
        pStock: poidsEnStock(l),
        pUsine: poidsResteUsine(l.mvts, l.poidsInitial),
        dernier: l.mvts.length ? l.mvts[l.mvts.length - 1].date_mouvement : ''
      }
    })
    etats.sort((a, b) =>
      (a.l.numCmdFab || '~').localeCompare(b.l.numCmdFab || '~', 'fr', { numeric: true }) ||
      a.client.localeCompare(b.client, 'fr') ||
      a.l.arrivee.localeCompare(b.l.arrivee) ||
      a.l.code.localeCompare(b.l.code)
    )
    for (const e of etats) {
      lignes.push([
        e.l.code,
        e.l.numCmdFab || '',
        e.client,
        e.numClient,
        fmtDateAnalyse(e.l.arrivee),
        fmtDateAnalyse(e.l.dateReception),
        e.l.lot,
        e.l.fournisseur,
        e.l.numCommande,
        e.l.typeProduit,
        e.l.dimension,
        e.l.matiere,
        e.l.durete,
        e.l.revetement,
        e.l.poidsInitial.toFixed(2),
        e.pStock.toFixed(2),
        e.pUsine.toFixed(2),
        LIBELLES_STATUT[e.l.statut] || e.l.statut,
        LIBELLES_LIEU[e.l.lieu] || e.l.lieu,
        String(e.l.sortiesUsine.length),
        e.pSorties.toFixed(2),
        String(e.l.retoursUsine.length),
        e.pRetours.toFixed(2),
        poidsNet(e.pSorties, e.pRetours).toFixed(2),
        e.dernier ? fmtDateAnalyse(e.dernier) : ''
      ])
    }
    telechargerCSV(`etats_stock_${SITE.code}_${new Date().toISOString().split('T')[0]}.csv`, lignes)
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-3 sm:p-6" style={{ backgroundImage: degradeSite }}>
        <div className="max-w-md w-full bg-white rounded-xl shadow-2xl p-4 sm:p-8">
          <div className="text-center mb-6"><div className="text-6xl mb-4">📦</div><h1 className="text-lg sm:text-2xl font-bold text-blue-900 mb-2">{SITE.nom} <span className="inline-block align-middle ml-1 px-2 py-0.5 rounded-full text-xs font-bold text-white" style={{ backgroundColor: SITE.accent }}>{SITE.code}</span></h1><p className="text-sm text-gray-600">Connectez-vous</p></div>
          <div className="space-y-4">
            <input type="text" value={login} onChange={e => setLogin(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAuth()} className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg" placeholder="Login" autoFocus />
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAuth()} className="w-full px-4 py-3 border-2 border-gray-300 rounded-lg" placeholder="Mot de passe" />
            {authError && <p className="text-red-600 text-sm text-center">{authError}</p>}
            <button onClick={handleAuth} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg">Se connecter</button>
          </div>
          <p className="mt-6 text-center text-xs text-gray-500">Lun-Ven 7h30-18h00 (Super Admin : permanent)</p>
        </div>
      </div>
    )
  }

  if (showEtiquette && bobinesToPrint.length > 0) {
    const baseUrl = getBaseUrl()
    return (
      <>
        <div className="etiquette-page min-h-screen p-2 sm:p-6"><div className="etiquette-sheet max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8">
          <div className="etiquette-toolbar flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-blue-900">🏷️ {bobinesToPrint.length} étiquette(s)</h1><div className="flex gap-2"><button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-md">🖨️ Imprimer</button><button onClick={() => { setShowEtiquette(false); setBobinesToPrint([]) }} className="text-red-600 px-4">✕</button></div></div>
          <div id="etiquettes-grid">{bobinesToPrint.map((b, i) => { const r = b.reception; const dim = r.type_materiel === 'Fil' ? `Ø${r.diametre_fil}` : `${r.largeur_feuillard}x${r.longueur_feuillard}`; return (<div key={i} className="etiquette"><div className="etiquette-content"><div className="etiquette-left"><p className="etiquette-code">{b.code_bobine}</p><p className="etiquette-gros text-blue-800">{dim}</p><p className="etiquette-gros text-green-800">{b.poids_initial} kg</p><p className="etiquette-gros">{r.matiere}</p><p className={`etiquette-gros ${classeDurete(r.durete)}`}>{r.durete}</p><p className="etiquette-gros" style={couleurRevItem(r.revetement)}>{r.revetement}</p></div><div className="etiquette-right"><QRCodeSVG value={`${baseUrl}/bobine/${b.code_bobine}`} size={90} /></div></div></div>) })}</div>
        </div></div>
        <style jsx global>{`.etiquette-header{font-size:.7rem;font-weight:bold}.etiquette-code{font-size:.85rem;font-family:monospace;font-weight:bold}.etiquette-gros{font-size:1.4rem;font-weight:bold;line-height:1.05}@media print{html,body{margin:0!important;padding:0!important;background:#fff!important}.etiquette-page{min-height:0!important;padding:0!important;margin:0!important;background:none!important}.etiquette-sheet{max-width:none!important;margin:0!important;padding:0!important;border-radius:0!important;box-shadow:none!important;background:none!important}.etiquette-toolbar{display:none!important}#etiquettes-grid{display:block!important;width:210mm;padding:0;margin:0;font-size:0;line-height:0}.etiquette{display:inline-block;vertical-align:top;width:33.333%;height:74mm;padding:1mm;box-sizing:border-box;border:0;margin:0;overflow:hidden;page-break-inside:avoid;break-inside:avoid}.etiquette-content{border:1px solid #000;border-radius:1mm;box-sizing:border-box;display:flex;flex-direction:row;height:100%;width:100%;gap:1.5mm;align-items:center;justify-content:center;padding:1.5mm;line-height:normal}.etiquette-left{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;text-align:left;gap:.1mm}.etiquette-right{flex:0 0 auto;display:flex;align-items:center;justify-content:center}.etiquette-right svg{width:32mm!important;height:32mm!important}.etiquette-header{font-size:13pt;line-height:1.0;font-weight:bold;width:100%}.etiquette-code{font-size:15pt;line-height:1.0}.etiquette-gros{font-size:19pt;line-height:1.0;width:100%}@page{size:A4 portrait;margin:0}}@media screen{#etiquettes-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.etiquette{border:2px solid #000;padding:8px;min-height:200px}.etiquette-content{display:flex;height:100%;gap:10px}.etiquette-left{flex:1;display:flex;flex-direction:column;justify-content:center}.etiquette-right{display:flex;align-items:center;justify-content:center}}`}</style>
      </>
    )
  }

  if (showScan) return (<div className="min-h-screen p-2 sm:p-6"><div className="max-w-2xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8"><div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-blue-900">📷 Scanner</h1><button onClick={() => { setShowScan(false); if (scannerRef.current) scannerRef.current.clear() }} className="text-red-600">✕</button></div><div id="reader" className="w-full"></div></div></div>)

  if (showEditLot && editingLot) {
    return (
      <div className="min-h-screen p-2 sm:p-6"><div className="max-w-6xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-orange-900">✏️ Éditer le lot</h1><button onClick={() => { setShowEditLot(false); setEditingLot(null) }} className="text-red-600">✕</button></div>
        <div className="mb-6 bg-orange-50 border border-orange-200 rounded-md p-4">
          <h2 className="text-lg font-semibold mb-3">Informations du lot</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><label className="block text-sm font-medium mb-1">Code Fournisseur</label><input value={editingLot.code_fournisseur} onChange={e => setEditingLot({ ...editingLot, code_fournisseur: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border rounded-md uppercase" maxLength={4} /></div>
            <div><label className="block text-sm font-medium mb-1">N° Commande</label><input value={editingLot.num_commande} onChange={e => setEditingLot({ ...editingLot, num_commande: e.target.value })} className="w-full px-3 py-2 border rounded-md" maxLength={2} /></div>
            <div><label className="block text-sm font-medium mb-1">N° Type Produit</label><input value={editingLot.num_type_produit} onChange={e => setEditingLot({ ...editingLot, num_type_produit: e.target.value })} className="w-full px-3 py-2 border rounded-md" maxLength={2} /></div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
            <div><label className="block text-sm font-medium mb-1">Type</label><select value={editingLot.type_materiel} onChange={e => setEditingLot({ ...editingLot, type_materiel: e.target.value })} className="w-full px-3 py-2 border rounded-md"><option value="Fil">Fil</option><option value="Feuillard">Feuillard</option></select></div>
            <div><label className="block text-sm font-medium mb-1">Date</label><input type="date" value={editingLot.date_reception.split('T')[0]} onChange={e => setEditingLot({ ...editingLot, date_reception: e.target.value })} className="w-full px-3 py-2 border rounded-md" /></div>
          </div>
          {editingLot.type_materiel === 'Fil' ? (<div className="mt-4"><label className="block text-sm font-medium mb-1">Diamètre</label><input type="number" step="0.01" value={editingLot.diametre_fil || ''} onChange={e => setEditingLot({ ...editingLot, diametre_fil: e.target.value })} className="w-full px-3 py-2 border rounded-md" /></div>) : (<div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4"><div><label className="block text-sm font-medium mb-1">Largeur</label><input type="number" step="0.01" value={editingLot.largeur_feuillard || ''} onChange={e => setEditingLot({ ...editingLot, largeur_feuillard: e.target.value })} className="w-full px-3 py-2 border rounded-md" /></div><div><label className="block text-sm font-medium mb-1">Longueur</label><input type="number" step="0.01" value={editingLot.longueur_feuillard || ''} onChange={e => setEditingLot({ ...editingLot, longueur_feuillard: e.target.value })} className="w-full px-3 py-2 border rounded-md" /></div></div>)}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
            <div><label className="block text-sm font-medium mb-1">Matière</label><select value={editingLot.matiere} onChange={e => setEditingLot({ ...editingLot, matiere: e.target.value })} className="w-full px-3 py-2 border rounded-md">{itemsMatiere.map(i => <option key={i.id} value={i.nom}>{i.nom}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">Dureté</label><select value={editingLot.durete} onChange={e => setEditingLot({ ...editingLot, durete: e.target.value })} className="w-full px-3 py-2 border rounded-md">{itemsDurete.map(i => <option key={i.id} value={i.nom}>{i.nom}</option>)}</select></div>
            <div><label className="block text-sm font-medium mb-1">Revêtement</label><select value={editingLot.revetement} onChange={e => setEditingLot({ ...editingLot, revetement: e.target.value })} className="w-full px-3 py-2 border rounded-md">{itemsRev.map(i => <option key={i.id} value={i.nom}>{i.nom}</option>)}</select></div>
          </div>
        </div>
        <div className="mb-6"><div className="flex justify-between items-center mb-3"><h2 className="text-lg font-semibold">Bobines ({editingLot.bobines.length})</h2><button onClick={() => { if (editingLot.bobines.length >= MAX_BOBINES_PAR_LOT) return alert(`Maximum ${MAX_BOBINES_PAR_LOT} bobines par lot`); setEditingLot({ ...editingLot, bobines: [...editingLot.bobines, { id: 0, code_bobine: '', num_bobine: editingLot.bobines.length + 1, poids_initial: '0', poids_actuel: '0', statut: 'EN_STOCK', lieu: 'STOCK_PRINCIPAL', num_commande_fabrication: '' }] }) }} className="bg-green-600 text-white px-4 py-2 rounded-md text-sm">➕ Ajouter</button></div>
          <div className="space-y-3 max-h-96 overflow-y-auto">{editingLot.bobines.map((b: any, i: number) => (<div key={i} className="border rounded-md p-4 bg-gray-50"><div className="flex justify-between"><h3 className="font-semibold text-sm">Bobine {i + 1}</h3><button onClick={() => { if (confirm('Supprimer ?')) setEditingLot({ ...editingLot, bobines: editingLot.bobines.filter((_: any, idx: number) => idx !== i) }) }} className="bg-red-600 text-white px-2 py-1 rounded text-xs">🗑️</button></div><div className="grid grid-cols-3 gap-3 mt-2"><div><label className="text-xs">Poids init.</label><input type="number" step="0.01" value={b.poids_initial} onChange={e => setEditingLot({ ...editingLot, bobines: editingLot.bobines.map((x: any, idx: number) => idx === i ? { ...x, poids_initial: e.target.value } : x) })} className="w-full px-2 py-1 border rounded text-sm" /></div><div><label className="text-xs">Poids act.</label><input type="number" step="0.01" value={b.poids_actuel} onChange={e => setEditingLot({ ...editingLot, bobines: editingLot.bobines.map((x: any, idx: number) => idx === i ? { ...x, poids_actuel: e.target.value } : x) })} className="w-full px-2 py-1 border rounded text-sm" /></div><div><label className="text-xs">Statut</label><select value={b.statut} onChange={e => setEditingLot({ ...editingLot, bobines: editingLot.bobines.map((x: any, idx: number) => idx === i ? { ...x, statut: e.target.value } : x) })} className="w-full px-2 py-1 border rounded text-sm"><option value="EN_STOCK">En stock</option><option value="PARTIELLE">Partielle</option><option value="VIDE">Vide</option><option value="DECHET">Déchet</option></select></div></div><div className="grid grid-cols-2 gap-3 mt-2"><div><label className="text-xs">Lieu</label><select value={b.lieu} onChange={e => setEditingLot({ ...editingLot, bobines: editingLot.bobines.map((x: any, idx: number) => idx === i ? { ...x, lieu: e.target.value } : x) })} className="w-full px-2 py-1 border rounded text-sm"><option value="STOCK_PRINCIPAL">Stock</option><option value="USINE">Usine</option><option value="DECHET">Déchet</option></select></div><div><label className="text-xs">N° Cmd Fab</label><input value={b.num_commande_fabrication || ''} onChange={e => setEditingLot({ ...editingLot, bobines: editingLot.bobines.map((x: any, idx: number) => idx === i ? { ...x, num_commande_fabrication: e.target.value } : x) })} className="w-full px-2 py-1 border rounded text-sm" /></div></div></div>))}</div>
        </div>
        <div className="flex gap-3"><button onClick={() => { setShowEditLot(false); setEditingLot(null) }} className="flex-1 bg-gray-300 py-3 rounded-md">Annuler</button><button onClick={async () => { try { const res = await fetch(`/api/lots/${editingLot.id}/update`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(editingLot) }); if (res.ok) { alert('✅ Lot mis à jour'); setShowEditLot(false); setEditingLot(null); chargerBobines(); chargerLots() } else alert((await res.json()).error) } catch (e) { alert('❌') } }} className="flex-1 bg-green-600 text-white py-3 rounded-md">✓ Sauvegarder</button></div>
        <div className="mt-4 bg-yellow-50 border border-yellow-200 rounded-md p-3 text-sm text-yellow-800">⚠️ Modifier le code du lot renomme toutes les bobines. Supprimer une bobine efface son historique.</div>
      </div></div>
    )
  }

  // --- PAGE HOME ---
  if (currentPage === 'home') {
    return (
      <div className="min-h-screen p-2 sm:p-6" style={{ backgroundImage: degradeSite }}>
        <div className="max-w-4xl mx-auto">
          {bandeauBase}
          <div className="bg-white rounded-xl shadow-lg p-4 mb-6 flex justify-between items-center">
            <div><p className="text-xs text-gray-600">Connecté en tant que</p><p className="font-bold text-blue-900">{currentUser}</p></div>
            <div className="flex items-center gap-3"><span className="px-3 py-1 rounded-full text-sm font-bold text-white" style={{ backgroundColor: SITE.accent }}>{SITE.code}</span><button onClick={handleLogout} className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm">🚪 Déconnexion</button></div>
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold text-center text-blue-900 mb-6 sm:mb-12">📦 {SITE.nom} <span className="inline-block align-middle ml-1 px-2 py-0.5 rounded-full text-base font-bold text-white" style={{ backgroundColor: SITE.accent }}>{SITE.code}</span></h1>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
            {(isAdmin || isSuper) && (<button onClick={() => setCurrentPage('etat')} className="bg-green-600 hover:bg-green-700 text-white font-bold py-6 sm:py-12 rounded-xl text-xl sm:text-2xl shadow-lg transition transform hover:scale-105">📊 État</button>)}
            {isSuper && (<button onClick={() => setCurrentPage('autre')} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-6 sm:py-12 rounded-xl text-xl sm:text-2xl shadow-lg transition transform hover:scale-105">🔐 Autre</button>)}
            {!isSuper && !isAdmin && (<div className="col-span-2 text-center text-gray-500 py-12"><p className="text-lg">Bienvenue {currentUser}</p><p className="text-sm mt-2">Contactez un administrateur pour accéder aux fonctionnalités.</p></div>)}
          </div>
        </div>
      </div>
    )
  }

  // --- PAGE AUTRE ---
  if (currentPage === 'autre') {
    return (
      <div className="min-h-screen p-2 sm:p-6">
        <div className="max-w-6xl mx-auto">
          {bandeauBase}
          <div className="bg-white rounded-xl shadow-lg p-4 sm:p-6 mb-6 flex flex-wrap justify-between items-center gap-2">
            <div><h1 className="text-lg sm:text-2xl font-bold">🔐 Administration <span className="ml-2 text-sm bg-gray-200 text-gray-700 px-2 py-1 rounded align-middle">Version {APP_VERSION}</span><span className="ml-2 text-sm px-2 py-1 rounded align-middle text-white" style={{ backgroundColor: SITE.accent }}>{infoSite?.app ?? SITE.code}</span></h1><p className="text-sm text-gray-600">Super Admin : {currentUser}</p><p className="text-xs text-gray-500 mt-1">Base « {infoSite?.connexion.base ?? '…'} » sur {infoSite?.connexion.hote ?? '…'} · {infoSite?.stats.bobines ?? '…'} bobines · {infoSite?.stats.mouvements ?? '…'} mouvements · {infoSite?.stats.utilisateurs ?? '…'} utilisateurs{infoSite ? (infoSite.base.conflit ? ' · ⚠️ propriétaire : ' + infoSite.base.code : ' · propriétaire : ' + infoSite.base.code) : ''}</p></div>
            <button onClick={() => { setCurrentPage('home'); setAutreSection('actions') }} className="bg-gray-600 text-white px-4 py-2 rounded-lg">← Accueil</button>
          </div>
          <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
            <h2 className="text-xl font-bold mb-4">⚡ Actions rapides</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button onClick={() => setCurrentPage('arrivage')} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-6 rounded-xl text-lg shadow">➕ Nouvel Arrivage</button>
              <button onClick={() => setCurrentPage('usine')} className="bg-purple-600 hover:bg-purple-700 text-white font-bold py-6 rounded-xl text-lg shadow">➡️ Vers Usine</button>
              <button onClick={() => setCurrentPage('retour_usine')} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-6 rounded-xl text-lg shadow">🔙 Retour Usine</button>
              <button onClick={() => setCurrentPage('retour')} className="bg-red-600 hover:bg-red-700 text-white font-bold py-6 rounded-xl text-lg shadow">🗑️ Retour</button>
              <button onClick={() => { setCurrentPage('analyse'); chargerAnalyse() }} className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-6 rounded-xl text-lg shadow">📈 Analyse mouvements</button>
            </div>
          </div>
          <div className="bg-white rounded-xl shadow-lg overflow-hidden">
            <div className="flex border-b overflow-x-auto">
              {['actions', 'items', 'lots', 'users', 'history', 'operations', 'export', 'backup', 'reset'].map(s => (
                <button key={s} onClick={() => { setAutreSection(s as AutreSection); if (s === 'lots') chargerLots(); if (s === 'users') chargerUsers(); if (s === 'history') chargerHistory(); if (s === 'operations') chargerOperations(); if (s === 'export') chargerBobines() }}
                  className={`px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-base font-semibold whitespace-nowrap ${autreSection === s ? 'bg-blue-600 text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
                  {{ actions: '⚡ Actions', items: '📝 Items', lots: '📦 Lots', users: '👥 Utilisateurs', history: '📊 Historique', operations: '🔄 Opérations', export: '📤 EXPORT', backup: '💾 Backup', reset: '⚠️ Reset' }[s]}
                </button>
              ))}
            </div>
            <div className="p-6">
              {autreSection === 'items' && <ItemsManager onItemsChange={chargerItems} />}
              {autreSection === 'lots' && (
                <div>
                  {lots.length === 0 ? <p className="text-center py-8 text-gray-500">Cliquez sur l'onglet pour charger</p> : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs sm:text-sm">
                        <thead className="bg-gray-100">
                          <tr><th className="px-3 py-2 text-left">Code</th><th className="px-3 py-2 text-left">Fournisseur</th><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-right">Nb</th><th className="px-3 py-2 text-center">Action</th></tr>
                        </thead>
                        <tbody>
                          {lots.map(l => (
                            <tr key={l.id} className="border-b hover:bg-gray-50">
                              <td className="px-3 py-2 font-mono font-semibold">{l.nom}</td>
                              <td className="px-3 py-2">{l.code_fournisseur}</td>
                              <td className="px-3 py-2">{new Date(l.date_reception).toLocaleDateString('fr-FR')}</td>
                              <td className="px-3 py-2 text-right">{l.nb_bobines}</td>
                              <td className="px-3 py-2 text-center"><div className="flex gap-1 justify-center"><button onClick={() => handleEditLot(l.id)} className="bg-orange-600 hover:bg-orange-700 text-white px-3 py-1 rounded text-xs">✏️ Éditer</button><button onClick={() => imprimerEtiquettesLot(l)} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">🏷️ Étiquettes</button></div></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              {autreSection === 'users' && (
                <div>
                  {users.length === 0 && <div className="bg-yellow-50 border border-yellow-200 rounded-md p-4 mb-4"><p className="text-sm text-yellow-800 mb-2">Aucun utilisateur. Créez les défauts :</p><button onClick={async () => { try { await fetch('/api/users/init', { method: 'POST' }); chargerUsers(); alert('✅ Créés') } catch (e) { alert('❌') } }} className="bg-yellow-600 text-white px-4 py-2 rounded-md text-sm">🔄 Créer défauts</button></div>}
                  <div className="bg-blue-50 border border-blue-200 rounded-md p-4 mb-4">
                    <h3 className="font-semibold mb-3">➕ Ajouter</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input placeholder="Login" value={newUser.login} onChange={e => setNewUser({ ...newUser, login: e.target.value })} className="px-3 py-2 border rounded" />
                      <input placeholder="Password" value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} className="px-3 py-2 border rounded" />
                      <div className="flex items-center gap-2"><input type="checkbox" checked={newUser.isSuper} onChange={e => setNewUser({ ...newUser, isSuper: e.target.checked })} className="w-4 h-4" /><label className="text-sm">Super</label></div>
                      <div className="flex items-center gap-2"><input type="checkbox" checked={newUser.isAdmin} onChange={e => setNewUser({ ...newUser, isAdmin: e.target.checked })} className="w-4 h-4" /><label className="text-sm">Admin</label></div>
                    </div>
                    <button onClick={async () => { try { const res = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newUser) }); if (res.ok) { setNewUser({ login: '', password: '', isSuper: false, isAdmin: false }); chargerUsers() } else alert((await res.json()).error) } catch (e) { alert('❌') } }} className="mt-3 bg-green-600 text-white px-4 py-2 rounded-md text-sm">✓ Ajouter</button>
                  </div>
                  <div className="space-y-2">
                    {users.map(u => (
                      <div key={u.id} className="border rounded-md p-3 bg-gray-50">
                        {editingUser?.id === u.id ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <input type="text" value={editingUser.login} onChange={e => setEditingUser({ ...editingUser, login: e.target.value })} className="px-3 py-2 border rounded-md" />
                              <input type="text" value={editingUser.password} onChange={e => setEditingUser({ ...editingUser, password: e.target.value })} className="px-3 py-2 border rounded-md" placeholder="Nouveau mot de passe" />
                              <div className="flex items-center gap-2"><input type="checkbox" checked={editingUser.isSuper} onChange={e => setEditingUser({ ...editingUser, isSuper: e.target.checked })} className="w-4 h-4" /><label className="text-sm">Super</label></div>
                              <div className="flex items-center gap-2"><input type="checkbox" checked={editingUser.isAdmin} onChange={e => setEditingUser({ ...editingUser, isAdmin: e.target.checked })} className="w-4 h-4" /><label className="text-sm">Admin</label></div>
                            </div>
                            <div className="flex gap-2">
                              <button onClick={handleUpdateUser} className="bg-green-600 hover:bg-green-700 text-white px-3 py-1 rounded text-sm">✓ Sauvegarder</button>
                              <button onClick={() => setEditingUser(null)} className="bg-gray-400 hover:bg-gray-500 text-white px-3 py-1 rounded text-sm">✕ Annuler</button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex justify-between items-center">
                            <div>
                              <span className="font-semibold">{u.login}</span>
                              <span className="ml-3 text-xs text-gray-500">{u.password}</span>
                              {u.isSuper && <span className="ml-2 px-2 py-1 bg-purple-100 text-purple-800 rounded text-xs">Super</span>}
                              {u.isAdmin && <span className="ml-2 px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs">Admin</span>}
                              {!u.actif && <span className="ml-2 px-2 py-1 bg-red-100 text-red-800 rounded text-xs">Désactivé</span>}
                            </div>
                            <div className="flex gap-2">
                              <button onClick={() => setEditingUser(u)} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">✏️</button>
                              <button onClick={async () => { if (confirm('Supprimer ?')) { await fetch(`/api/users?id=${u.id}`, { method: 'DELETE' }); chargerUsers() } }} className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded text-xs">🗑️</button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {autreSection === 'history' && (
                <div>{history.length === 0 ? <p className="text-center py-8 text-gray-500">Aucune connexion</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead className="bg-gray-100"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">User</th><th className="px-3 py-2 text-left">IP</th><th className="px-3 py-2 text-left">Appareil</th></tr></thead>
                      <tbody>{history.map(l => (<tr key={l.id} className="border-b hover:bg-gray-50"><td className="px-3 py-2 text-xs">{new Date(l.date_connexion).toLocaleString('fr-FR')}</td><td className="px-3 py-2 font-semibold">{l.utilisateur}</td><td className="px-3 py-2 text-xs text-gray-600">{l.ip_address || '-'}</td><td className="px-3 py-2 text-xs text-gray-600 max-w-xs truncate">{l.appareil}</td></tr>))}</tbody>
                    </table>
                  </div>
                )}</div>
              )}
              {autreSection === 'operations' && (
                <div>
                  <div className="flex justify-between items-center mb-3">
                    <p className="text-sm text-gray-600">Historique des opérations — {operations.length} dernier(s) mouvement(s) de bobines</p>
                    <button onClick={chargerOperations} className="bg-gray-600 hover:bg-gray-700 text-white px-3 py-1 rounded text-xs">↻ Rafraîchir</button>
                  </div>
                  {chargementOperations ? <p className="text-center py-8 text-gray-500">Chargement…</p> : operations.length === 0 ? <p className="text-center py-8 text-gray-500">Aucune opération</p> : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs sm:text-sm">
                        <thead className="bg-gray-100"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Heure</th><th className="px-3 py-2 text-left">Bobine</th><th className="px-3 py-2 text-left">Dimension</th><th className="px-3 py-2 text-left">Sens du mouvement</th><th className="px-3 py-2 text-right">Poids (kg)</th><th className="px-3 py-2 text-left">Lieu après</th><th className="px-3 py-2 text-left">Client / Cmd</th><th className="px-3 py-2 text-left">User</th><th className="px-3 py-2 text-left">Note</th></tr></thead>
                        <tbody>
                          {operations.map(o => {
                            const d = new Date(o.date_mouvement)
                            const sens = SENS_MOUVEMENT[o.type_mouvement]
                            return (
                              <tr key={o.id} className="border-b hover:bg-gray-50">
                                <td className="px-3 py-2 text-xs whitespace-nowrap">{d.toLocaleDateString('fr-FR')}</td>
                                <td className="px-3 py-2 text-xs whitespace-nowrap">{d.toLocaleTimeString('fr-FR')}</td>
                                <td className="px-3 py-2 font-mono font-semibold">{o.code_bobine}</td>
                                <td className="px-3 py-2 text-xs">{o.dimension} <span style={couleurRevItem(o.revetement)}>{o.revetement}</span></td>
                                <td className={`px-3 py-2 text-xs font-semibold ${sens ? sens.classe : 'text-gray-700'}`}>{sens ? sens.label : o.type_mouvement}</td>
                                <td className="px-3 py-2 text-right font-semibold">{parseFloat(o.poids_mouvement).toFixed(2)}</td>
                                <td className="px-3 py-2 text-xs">{LIBELLES_LIEU[o.lieu_destination || ''] || '-'}</td>
                                <td className="px-3 py-2 text-xs">{o.client || o.n_commande_client ? `${o.client || '-'}${o.n_commande_client ? ` · ${o.n_commande_client}` : ''}` : '-'}</td>
                                <td className="px-3 py-2 font-semibold">{o.utilisateur || '—'}</td>
                                <td className="px-3 py-2 text-xs text-gray-600 max-w-xs truncate">{[o.num_commande_fabrication ? `Cmd fab ${o.num_commande_fabrication}` : '', o.texte_libre || ''].filter(Boolean).join(' · ')}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              {autreSection === 'backup' && (
                <div className="space-y-4">
                  <button onClick={handleExportBase} className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-md font-semibold">📥 Exporter toute la base (CSV)</button>
                  <p className="text-xs text-gray-500">1 fichier CSV contenant : réceptions, bobines, mouvements, items</p>
                  <div className="bg-gray-50 border rounded-md p-4">
                    <h3 className="text-sm font-semibold mb-3">📤 Importer</h3>
                    <input type="file" accept=".csv" onChange={e => setBackupFile(e.target.files?.[0] || null)} className="flex-1 text-sm" />
                    {backupFile && <p className="text-xs text-green-700 mt-2">✅ {backupFile.name}</p>}
                    <button onClick={handleImportBase} className="mt-3 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md">📤 Restaurer</button>
                    <p className="text-xs text-red-600 mt-2">⚠️ Écrase les données actuelles.</p>
                  </div>
                  <div className="bg-blue-50 border rounded-md p-4">
                    <h3 className="text-sm font-semibold mb-2">📊 Exports partiels</h3>
                    <div className="flex gap-2 flex-wrap">
                      <button onClick={() => exporterCSV('stock')} className="bg-green-600 text-white px-4 py-2 rounded-md text-sm">💾 Stock</button>
                      <button onClick={() => exporterCSV('mouvements')} className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm">📥 Mouvements</button>
                      <input type="text" value={commandeFilter} onChange={e => setCommandeFilter(e.target.value)} className="px-3 py-2 border rounded-md" placeholder="N° commande" />
                      <button onClick={() => exporterCSV('mouvements')} className="bg-blue-600 text-white px-4 py-2 rounded-md">Exporter</button>
                    </div>
                  </div>
                  <div className="bg-purple-50 border rounded-md p-4">
                    <h3 className="text-sm font-semibold mb-2">📉 Consommation</h3>
                    <div className="flex gap-2 items-center">
                      <input type="number" value={moisConso} onChange={e => setMoisConso(parseInt(e.target.value) || 1)} min="1" max="120" className="w-20 px-3 py-2 border rounded-md" />
                      <span>mois</span>
                      <button onClick={() => exporterCSV('consommation')} className="bg-orange-600 text-white px-4 py-2 rounded-md">📈 Exporter</button>
                    </div>
                  </div>
                </div>
              )}
              {autreSection === 'export' && (
                <div className="space-y-4">
                  <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
                    <h3 className="text-sm font-semibold mb-2">🔎 Filtrer les pointages (optionnel)</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div><label className="block text-xs text-gray-600 mb-1">Du</label><input type="date" value={exportDebut} onChange={e => setExportDebut(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm" /></div>
                      <div><label className="block text-xs text-gray-600 mb-1">Au</label><input type="date" value={exportFin} onChange={e => setExportFin(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm" /></div>
                      <div><label className="block text-xs text-gray-600 mb-1">Code bobine contient</label><input value={exportBobine} onChange={e => setExportBobine(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm" placeholder="ex : MUGA" /></div>
                      <div><label className="block text-xs text-gray-600 mb-1">Type de pointage</label>
                        <select value={exportType} onChange={e => setExportType(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm">
                          <option value="">Tous</option>
                          {Object.entries(LABELS_TYPE_MOUVEMENT).map(([k, v]) => (<option key={k} value={k}>{v.replace(/^[^a-zA-Z]+/, '')}</option>))}
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-wrap">
                    <button onClick={handleExportPointages} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6 py-3 rounded-md">📥 Exporter les pointages (CSV)</button>
                    <span className="text-sm text-gray-600">{pointagesFiltres.length} pointage(s) — entrées, sorties usine, retours, rebuts…</span>
                  </div>
                  <div className="bg-gray-50 border rounded-md p-4">
                    <h3 className="text-sm font-semibold mb-2">📄 Export serveur (historique complet, très gros volumes)</h3>
                    <button onClick={() => window.open('/api/export/pointages', '_blank')} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-md text-sm">🌐 Tous les pointages (serveur)</button>
                    <p className="text-xs text-gray-500 mt-2">Fichier CSV lisible dans Excel (séparateur ;)</p>
                  </div>
                </div>
              )}
              {autreSection === 'reset' && (
                <div className="bg-red-50 border border-red-300 rounded-md p-6">
                  <p className="text-sm text-red-800 mb-4">Supprime TOUTES les données (réceptions, bobines, mouvements, items). Les utilisateurs et l'historique sont conservés.</p>
                  <button onClick={handleReset} className="bg-red-600 hover:bg-red-700 text-white font-semibold py-3 px-6 rounded-md">⚠️ Réinitialiser</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // --- PAGE ANALYSE ---
  if (currentPage === 'analyse') {
    return (
      <div className="min-h-screen p-2 sm:p-6"><div className="max-w-6xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
          <h1 className="text-lg sm:text-2xl font-bold text-teal-900">📈 Analyse des mouvements <span className="ml-2 text-sm bg-gray-200 text-gray-700 px-2 py-1 rounded align-middle">Version {APP_VERSION}</span></h1>
          <div className="flex gap-2">
            <button onClick={chargerAnalyse} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded-md text-sm">🔄 Actualiser</button>
            <button onClick={() => { setCurrentPage('autre'); setAutreSection('actions') }} className="text-red-600">✕</button>
          </div>
        </div>
        <div className="bg-teal-50 border border-teal-200 rounded-md p-4 mb-6">
          <label className="block text-sm font-medium mb-2">Analyser par :</label>
          <div className="flex flex-wrap gap-2">
            {([['diametre', '📏 Par produit'], ['lot', '📦 Par lot'], ['fournisseur', '🏭 Par fournisseur'], ['mouvements', '🔄 Par mouvements']] as const).map(([k, lbl]) => (
              <button key={k} onClick={() => { setGroupeAnalyse(k); setAnalyseLotSel(''); setAnalyseFournSel(''); setAnalyseDimSels([]); setAnalyseDureteSel(''); setAnalyseRevSel(''); setMouvDureteSels([]); setMouvRevSels([]) }} className={`px-4 py-2 rounded-md text-sm ${groupeAnalyse === k ? 'bg-teal-600 text-white' : 'bg-white border'}`}>{lbl}</button>
            ))}
          </div>
          {groupeAnalyse === 'mouvements' && (
            <div className="mt-3 bg-white border border-orange-300 rounded-md p-3">
              <p className="text-xs text-gray-700 font-medium mb-2">{"Période des changements de lieu (stock → usine) — affichage trié par poids net, sorties moins retours"}</p>
              <div className="flex flex-wrap items-center gap-2">
                {([['tout', 'Tout'], ['3m', '3 mois'], ['6m', '6 mois'], ['12m', '12 mois']] as const).map(([k, lbl]) => (
                  <button key={k} onClick={() => appliquerPresetMouv(k)} className={`px-3 py-1 rounded-md text-sm ${mouvPreset === k ? 'bg-orange-600 text-white' : 'bg-white border'}`}>{lbl}</button>
                ))}
                <span className="text-xs text-gray-500">ou</span>
                <label className="text-xs text-gray-700">Début <input type="date" value={mouvDebut} onChange={e => { setMouvDebut(e.target.value); setMouvPreset('perso') }} className="ml-1 px-2 py-1 border rounded-md text-sm" /></label>
                <label className="text-xs text-gray-700">Fin <input type="date" value={mouvFin} onChange={e => { setMouvFin(e.target.value); setMouvPreset('perso') }} className="ml-1 px-2 py-1 border rounded-md text-sm" /></label>
              </div>
              <p className="text-xs text-gray-600 mt-2">Période active : <span className="font-semibold text-orange-700">{libellePeriodeMouv()}</span> — net stock → usine : <span className="font-semibold text-orange-700">{analyseTotalTransfers.poidsNet.toFixed(2)} kg</span> (sorties {analyseTotalTransfers.poidsTransferts.toFixed(2)} kg − retours {analyseTotalTransfers.poidsRetours.toFixed(2)} kg en {analyseTotalTransfers.nbTransferts} mouvement(s))</p>
            </div>
          )}
          <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
            {groupeAnalyse === 'mouvements' && (<>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Dureté (plusieurs possibles)</label>
                <details className="relative">
                  <summary className="w-full px-3 py-2 border rounded-md text-sm bg-white cursor-pointer list-none">{mouvDureteSels.length === 0 ? 'Toutes les duretés' : `${mouvDureteSels.length} dureté(s) : ${mouvDureteSels.join(', ')}`}</summary>
                  <div className="absolute z-10 mt-1 w-full max-h-72 overflow-y-auto bg-white border rounded-md shadow-lg p-2">
                    <button type="button" onClick={() => setMouvDureteSels([])} className="w-full text-left text-xs text-teal-700 px-2 py-1 hover:bg-teal-50 rounded">Toutes les duretés</button>
                    {analyseOptions.duretes.map(d => (
                      <label key={d} className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-gray-50 rounded cursor-pointer">
                        <input type="checkbox" checked={mouvDureteSels.includes(d)} onChange={() => setMouvDureteSels(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d])} />
                        <span className={classeDurete(d)}>{d}</span>
                      </label>
                    ))}
                  </div>
                </details>
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Revêtement (plusieurs possibles)</label>
                <details className="relative">
                  <summary className="w-full px-3 py-2 border rounded-md text-sm bg-white cursor-pointer list-none">{mouvRevSels.length === 0 ? 'Tous les revêtements' : `${mouvRevSels.length} revêtement(s) : ${mouvRevSels.join(', ')}`}</summary>
                  <div className="absolute z-10 mt-1 w-full max-h-72 overflow-y-auto bg-white border rounded-md shadow-lg p-2">
                    <button type="button" onClick={() => setMouvRevSels([])} className="w-full text-left text-xs text-teal-700 px-2 py-1 hover:bg-teal-50 rounded">Tous les revêtements</button>
                    {analyseOptions.revetements.map(r => (
                      <label key={r} className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-gray-50 rounded cursor-pointer">
                        <input type="checkbox" checked={mouvRevSels.includes(r)} onChange={() => setMouvRevSels(prev => prev.includes(r) ? prev.filter(x => x !== r) : [...prev, r])} />
                        <span style={couleurRevItem(r)}>{r}</span>
                      </label>
                    ))}
                  </div>
                </details>
              </div>
            </>)}
            {groupeAnalyse === 'lot' && (
              <div>
                <label className="block text-xs text-gray-600 mb-1">Sélectionner un lot</label>
                <select value={analyseLotSel} onChange={e => setAnalyseLotSel(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm">
                  <option value="">Tous les lots</option>
                  {analyseOptions.lots.map(([k, lbl]) => (<option key={k} value={k}>{lbl}</option>))}
                </select>
              </div>
            )}
            {groupeAnalyse === 'fournisseur' && (
              <div>
                <label className="block text-xs text-gray-600 mb-1">Sélectionner un fournisseur</label>
                <select value={analyseFournSel} onChange={e => setAnalyseFournSel(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm">
                  <option value="">Tous les fournisseurs</option>
                  {analyseOptions.fournisseurs.map(f => (<option key={f} value={f}>{f}</option>))}
                </select>
              </div>
            )}
            {groupeAnalyse === 'diametre' && (<>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Dimension (diamètre / feuillard) : plusieurs possibles</label>
                <details className="relative">
                  <summary className="w-full px-3 py-2 border rounded-md text-sm bg-white cursor-pointer list-none">{analyseDimSels.length === 0 ? 'Toutes les dimensions' : `${analyseDimSels.length} dimension(s) : ${analyseDimSels.join(', ')}`}</summary>
                  <div className="absolute z-10 mt-1 w-full max-h-72 overflow-y-auto bg-white border rounded-md shadow-lg p-2">
                    <button type="button" onClick={() => { setAnalyseDimSels([]); setAnalyseDureteSel(''); setAnalyseRevSel('') }} className="w-full text-left text-xs text-teal-700 px-2 py-1 hover:bg-teal-50 rounded">Toutes les dimensions</button>
                    {analyseOptions.dimensions.map(d => (
                      <label key={d} className="flex items-center gap-2 px-2 py-1 text-sm hover:bg-gray-50 rounded cursor-pointer">
                        <input type="checkbox" checked={analyseDimSels.includes(d)} onChange={() => { setAnalyseDimSels(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]); setAnalyseDureteSel(''); setAnalyseRevSel('') }} />
                        {d}
                      </label>
                    ))}
                  </div>
                </details>
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Dureté</label>
                <select value={analyseDureteSel} onChange={e => { setAnalyseDureteSel(e.target.value); setAnalyseRevSel('') }} className="w-full px-3 py-2 border rounded-md text-sm">
                  <option value="">Toutes les duretés</option>
                  {analyseDuretesDispo.map(d => (<option key={d} value={d}>{d}</option>))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">Revêtement</label>
                <select value={analyseRevSel} onChange={e => setAnalyseRevSel(e.target.value)} className="w-full px-3 py-2 border rounded-md text-sm">
                  <option value="">Tous les revêtements</option>
                  {analyseRevsDispo.map(r => (<option key={r} value={r} style={couleurRevItem(r)}>{r}</option>))}
                </select>
              </div>
            </>)}
            <div>
              <label className="block text-xs text-gray-600 mb-1">🔍 N° commande fabrication</label>
              <input value={rechercheCmdFab} onChange={e => setRechercheCmdFab(e.target.value)} list="analyse-cmdfab" className="w-full px-3 py-2 border rounded-md text-sm" placeholder="Choisir ou saisir une cmd fab…" />
              <datalist id="analyse-cmdfab">
                {analyseOptions.cmdFabs.map(c => <option key={c} value={c} />)}
              </datalist>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-xs text-gray-600 font-medium">Affichage :</span>
            <button onClick={() => setAnalyseModeDetail(false)} className={`px-4 py-2 rounded-md text-sm ${!analyseModeDetail ? 'bg-teal-600 text-white' : 'bg-white border'}`}>📋 Mode résumé</button>
            <button onClick={() => setAnalyseModeDetail(true)} className={`px-4 py-2 rounded-md text-sm ${analyseModeDetail ? 'bg-teal-600 text-white' : 'bg-white border'}`}>🔎 Mode détail</button>
          </div>
          {(analyseLotSel || analyseFournSel || analyseDimSels.length > 0 || analyseDureteSel || analyseRevSel || rechercheCmdFab || mouvPreset !== 'tout' || mouvDureteSels.length > 0 || mouvRevSels.length > 0) && (
            <button onClick={() => { setAnalyseLotSel(''); setAnalyseFournSel(''); setAnalyseDimSels([]); setAnalyseDureteSel(''); setAnalyseRevSel(''); setRechercheCmdFab(''); setMouvPreset('tout'); setMouvDebut(''); setMouvFin(''); setMouvDureteSels([]); setMouvRevSels([]) }} className="mt-3 bg-white border border-teal-300 text-teal-700 px-3 py-1 rounded-md text-xs">✕ Réinitialiser les filtres</button>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="bg-blue-50 border rounded-md p-3 text-center"><p className="text-xs text-gray-600">Bobines</p><p className="text-xl font-bold text-blue-800">{analyseTotal.nbBobines}</p></div>
          <div className="bg-gray-50 border rounded-md p-3 text-center"><p className="text-xs text-gray-600">Poids initial total</p><p className="text-xl font-bold text-gray-800">{analyseTotal.poidsInitial.toFixed(2)} kg</p></div>
          <div className="bg-green-50 border-2 border-green-300 rounded-md p-3 text-center"><p className="text-xs text-gray-600">En stock</p><p className="text-4xl font-bold text-green-800">{analyseTotal.poidsStock.toFixed(2)} kg</p><p className="text-xs text-gray-500">Resté à l'usine : {analyseTotal.poidsUsine.toFixed(2)} kg</p></div>
          <div className="bg-purple-50 border rounded-md p-3 text-center"><p className="text-xs text-gray-600">Sorties usine / retours</p><p className="text-xl font-bold text-purple-800">{analyseTotal.nbSorties} / {analyseTotal.nbRetours}</p><p className="text-xs text-gray-500">Rebuts : {analyseTotal.nbRebuts}</p></div>
          {groupeAnalyse === 'mouvements' && (
            <div className="bg-orange-50 border-2 border-orange-300 rounded-md p-3 text-center">
              <p className="text-xs text-gray-600">Net stock → usine (sorties − retours)</p>
              <p className="text-xl font-bold text-orange-700">{analyseTotalTransfers.poidsNet.toFixed(2)} kg</p>
              <p className="text-xs text-gray-500">sorties {analyseTotalTransfers.poidsTransferts.toFixed(2)} kg − retours {analyseTotalTransfers.poidsRetours.toFixed(2)} kg · {analyseTotalTransfers.nbTransferts} transfert(s) · {analyseTotalTransfers.nbBobines} bobine(s) · {libellePeriodeMouv()}</p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-3 mb-6">
          <button onClick={handleExportAnalyseSynthese} className="bg-green-600 hover:bg-green-700 text-white px-5 py-2 rounded-md text-sm font-semibold">📥 Exporter la synthèse (CSV)</button>
          <button onClick={handleExportAnalyseDetail} className="bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2 rounded-md text-sm font-semibold">📥 Exporter le détail des mouvements (CSV)</button>
          <button onClick={handleExportEtats} className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 rounded-md text-sm font-semibold">📥 Exporter les états (CSV)</button>
        </div>
        {chargementAnalyse ? <p className="text-center py-8 text-gray-500">Chargement…</p> : resultatsCmdFab ? (
          resultatsCmdFab.length === 0 ? <p className="text-center py-8 text-gray-500">Aucune bobine avec une cmd fab contenant « {rechercheCmdFab.trim()} »</p> : (
            <div className="border rounded-md overflow-hidden">
              <div className="bg-blue-100 px-4 py-2">
                <p className="font-bold text-gray-800">🔎 Cmd fab contenant « {rechercheCmdFab.trim()} » — {resultatsCmdFab.length} bobine(s) trouvée(s)</p>
                <p className="text-xs text-gray-600 mt-0.5">{analyseModeDetail ? 'Cliquer sur une ligne pour déplier ou replier son historique complet.' : 'Activer le mode détail pour voir chaque bobine.'}</p>
              </div>
              {analyseModeDetail ? (<div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm">
                <thead className="bg-gray-50"><tr><th className="px-3 py-2 text-left">Bobine</th><th className="px-3 py-2 text-left">Lot</th><th className="px-3 py-2 text-left">Dim</th><th className="px-3 py-2 text-left">Cmd fab</th><th className="px-3 py-2 text-right">Poids init.</th><th className="px-3 py-2 text-right whitespace-nowrap">Poids stock</th></tr></thead>
                <tbody>
                  {resultatsCmdFab.map(l => (
                    <Fragment key={l.id}>
                      <tr onClick={() => setBobineAnalyseDetail(bobineAnalyseDetail === l.id ? null : l.id)} className={`border-b cursor-pointer ${bobineAnalyseDetail === l.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                        <td className="px-3 py-2 font-mono font-semibold">{bobineAnalyseDetail === l.id ? '▾' : '▸'} {l.code}</td>
                        <td className="px-3 py-2">{l.lot}</td>
                        <td className="px-3 py-2">{l.dimension}</td>
                        <td className="px-3 py-2 font-mono text-xs">{l.numCmdFab || '-'}</td>
                        <td className="px-3 py-2 text-right">{l.poidsInitial.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-green-800">{affichagePoidsEnStock(l)}</td>
                      </tr>
                      {bobineAnalyseDetail === l.id && (
                        <tr><td colSpan={6} className="bg-blue-50 px-4 py-3">
                          <p className="text-xs font-semibold mb-2">Historique complet — {l.code}{l.numCmdFab ? ` · Cmd fab : ${l.numCmdFab}` : ''} · Lot {l.lot}</p>
                          <table className="w-full text-xs">
                            <thead><tr className="text-gray-600"><th className="text-left py-1 pr-3">Date</th><th className="text-left py-1 pr-3">Pointage</th><th className="text-right py-1 pr-3">Poids (kg)</th><th className="text-left py-1 pr-3">Lieu</th><th className="text-left py-1 pr-3">Client</th><th className="text-left py-1">Note</th></tr></thead>
                            <tbody>
                              {(() => {
                                const conso = consommationsRetour(l.mvts, l.poidsInitial)
                                const poidsMvt = poidsLorsMouvements(l.mvts, l.poidsInitial)
                                return l.mvts.map((m, idx) => (
                                <Fragment key={m.id}>
                                <tr className="border-t border-blue-100">
                                  <td className="py-1 pr-3 whitespace-nowrap">{new Date(m.date_mouvement).toLocaleString('fr-FR')}</td>
                                  <td className="py-1 pr-3">{LABELS_TYPE_MOUVEMENT[m.type_mouvement] || m.type_mouvement}</td>
                                  <td className="py-1 pr-3 text-right font-semibold">{poidsAffiche(m, poidsMvt.get(idx)).toFixed(2)}</td>
                                  <td className="py-1 pr-3">{m.lieu_destination || '-'}</td>
                                  <td className="py-1 pr-3">{m.client || '-'}</td>
                                  <td className="py-1">{m.texte_libre || ''}</td>
                                </tr>
                                {m.type_mouvement === 'RETOUR_USINE' && conso.has(m.id) && (
                                  <tr className="bg-orange-50 border-t border-orange-100 text-orange-800">
                                    <td className="py-1 pr-3"></td>
                                    <td className="py-1 pr-3 pl-4 font-semibold">↳ Poids consommé par le client</td>
                                    <td className="py-1 pr-3 text-right font-bold">{conso.get(m.id)!.toFixed(2)} kg</td>
                                    <td className="py-1 pr-3" colSpan={3}>
                                      {m.client || m.n_commande_client
                                        ? `${m.client || '-'}${m.n_commande_client ? ` · Cmd ${m.n_commande_client}` : ''}`
                                        : l.numCmdFab ? `Cmd fab ${l.numCmdFab}` : 'Consommation usine'}
                                    </td>
                                  </tr>
                                )}
                                </Fragment>
                                ))
                              })()}
                            </tbody>
                          </table>
                        </td></tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table></div>) : (
                <div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm">
                  <thead className="bg-gray-50"><tr><th className="px-3 py-2 text-left">Cmd fab</th><th className="px-3 py-2 text-right">Bobines</th><th className="px-3 py-2 text-right">Poids init.</th><th className="px-3 py-2 text-right">Poids actuel</th><th className="px-3 py-2 text-right">En stock</th><th className="px-3 py-2 text-right">Sorties usine</th></tr></thead>
                  <tbody>
                    {resumeCmdFab.map(r => (
                      <tr key={r.cmd} className="border-b hover:bg-gray-50">
                        <td className="px-3 py-2 font-mono font-semibold">{r.cmd}</td>
                        <td className="px-3 py-2 text-right">{r.nb}</td>
                        <td className="px-3 py-2 text-right">{r.pInit.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-green-800">{r.pActuel.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">{r.enStock}</td>
                        <td className="px-3 py-2 text-right">{r.sorties}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
            </div>
          )
        ) : analyseGroupes.length === 0 ? <p className="text-center py-8 text-gray-500">Aucune donnée pour cette sélection</p> : (
          <div className="space-y-6">
            {analyseGroupes.map(g => {
              const pStock = g.bobines.filter(l => l.lieu === 'STOCK_PRINCIPAL').reduce((s, l) => s + l.poidsActuel, 0)
              const pTransfere = g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.poidsNet || 0), 0)
              const nSorties = groupeAnalyse === 'mouvements'
                ? g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.transferts.length || 0), 0)
                : g.bobines.reduce((s, l) => s + l.sortiesUsine.length, 0)
              const nRetours = groupeAnalyse === 'mouvements'
                ? g.bobines.reduce((s, l) => s + (analyseTransfers.get(l.id)?.retours.length || 0), 0)
                : g.bobines.reduce((s, l) => s + l.retoursUsine.length, 0)
              const nRebuts = g.bobines.filter(l => l.dechets.length > 0).length
              return (
                <div key={g.key} className="border rounded-md overflow-hidden">
                  <div className="bg-gray-100 px-4 py-2">
                    <p className="font-bold text-gray-800">{g.icone}{' '}{g.parties.map((p, i) => (<Fragment key={i}>{i > 0 ? ' · ' : ''}{p.rev ? <span style={couleurRevItem(p.rev)}>{p.t}</span> : p.dur ? <span className={classeDurete(p.dur)}>{p.t}</span> : (groupeAnalyse === 'diametre' && i === 0 ? <span className="text-lg sm:text-xl">{p.t}</span> : p.t)}</Fragment>))}{g.parties.length > 0 && g.label ? ' · ' : ''}{groupeAnalyse === 'diametre' && g.label ? <span className="text-lg sm:text-xl">{g.label}</span> : g.label}{' '}<span className="text-xs font-normal text-gray-600">{g.sousTitreParts.length > 0 ? <>{g.sousTitreParts.map((p, i) => (<Fragment key={i}>{i > 0 ? ' · ' : ''}{p.rev ? <span style={couleurRevItem(p.rev)}>{p.t}</span> : p.dur ? <span className={classeDurete(p.dur)}>{p.t}</span> : p.t}</Fragment>))}{' · '}</> : (groupeAnalyse === 'mouvements' || groupeAnalyse === 'fournisseur') ? <>{g.sousTitre}{' · '}</> : null}{g.bobines.length} bobine(s) en stock : <span className={groupeAnalyse === 'diametre' ? 'text-lg sm:text-xl font-bold text-green-800' : 'text-base font-bold text-green-800'}>{pStock.toFixed(2)} kg</span>{groupeAnalyse === 'mouvements' && <> · <span className="font-bold text-orange-700">net stock → usine : {pTransfere.toFixed(2)} kg</span></>} · {nSorties} {groupeAnalyse === 'mouvements' ? 'transfert(s) stock→usine' : 'sortie(s) usine'} · {nRetours} retour(s) · {nRebuts} rebut(s)</span></p>
                  </div>
                  {analyseModeDetail && (<div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm">
                    <thead className="bg-gray-50"><tr><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '10%' }}>Bobine</th><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '6%' }}>Dim</th><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '5%' }}>Dureté</th><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '7%' }}>Revêt.</th><th className="px-2 py-2 text-right whitespace-nowrap" style={{ width: '6%' }}>Poids init.</th><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '8%' }}>Arrivée</th><th className="px-2 py-2 text-left whitespace-nowrap" style={{ width: '8%' }}>Cmd fab</th><th className="px-2 py-2 text-left whitespace-nowrap">{groupeAnalyse === 'mouvements' ? 'Transferts (période)' : 'Sorties usine'}</th><th className="px-2 py-2 text-left whitespace-nowrap">{groupeAnalyse === 'mouvements' ? 'Retours (période)' : 'Retours usine'}</th><th className="px-2 py-2 text-left whitespace-nowrap">Mise en déchet</th><th className="px-2 py-2 text-right whitespace-nowrap" style={{ width: '6%' }}>Reste usine</th><th className="px-2 py-2 text-right whitespace-nowrap" style={{ width: '7%' }}>Poids stock</th><th className="sticky right-0 z-10 bg-gray-50 border-l border-gray-200 px-2 py-2 text-left whitespace-nowrap" style={{ width: '6%' }}>Lieu</th></tr></thead>
                    <tbody>
                      {g.bobines.map(l => (
                        <Fragment key={l.id}>
                          <tr onClick={() => setBobineAnalyseDetail(bobineAnalyseDetail === l.id ? null : l.id)} className={`border-b cursor-pointer whitespace-nowrap ${bobineAnalyseDetail === l.id ? 'bg-teal-50' : 'hover:bg-gray-50'}`}>
                            <td className="px-2 py-2 font-mono font-semibold whitespace-nowrap">{bobineAnalyseDetail === l.id ? '▾' : '▸'} {l.code}</td>
                            <td className="px-2 py-2 whitespace-nowrap">{l.dimension}</td>
                            <td className={`px-2 py-2 whitespace-nowrap ${classeDurete(l.durete)}`}>{l.durete}</td>
                            <td className="px-2 py-2 whitespace-nowrap" style={couleurRevItem(l.revetement)}>{l.revetement}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{l.poidsInitial.toFixed(2)}</td>
                            <td className="px-2 py-2 whitespace-nowrap">{fmtDateAnalyse(l.arrivee)}</td>
                            <td className="px-2 py-2 font-mono text-xs">{l.numCmdFab || <span className="text-gray-400">-</span>}</td>
                            <td className="px-2 py-2 text-xs">{(() => {
                              const tr = transfertsAffiches(l)
                              if (tr.length === 0) return <span className="text-gray-400">-</span>
                              const txt = tr.map(t => `${fmtDateAnalyse(t.mvt.date_mouvement)}${groupeAnalyse === 'mouvements' ? ` (${t.poids.toFixed(2)} kg)` : ''}`).join(' · ')
                              return <>{txt}{groupeAnalyse === 'mouvements' && <span className="font-semibold text-orange-700">{` · net : ${(analyseTransfers.get(l.id)?.poidsNet ?? 0).toFixed(2)} kg`}</span>}</>
                            })()}</td>
                            <td className="px-2 py-2 text-xs">{retoursAffiches(l).length === 0 ? <span className="text-gray-400">-</span> : retoursAffiches(l).map(m => `${fmtDateAnalyse(m.date_mouvement)} (${parseFloat(m.poids_mouvement).toFixed(2)} kg)`).join(' · ')}</td>
                            <td className="px-2 py-2 text-xs text-red-700">{l.dechets.map(m => `🗑️ ${fmtDateAnalyse(m.date_mouvement)}`).join(' · ')}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{poidsResteUsineBobine(l) === 0 ? <span className="text-gray-300">-</span> : `${poidsResteUsineBobine(l).toFixed(2)}`}</td>
                            <td className="px-2 py-2 text-right font-semibold text-green-800 tabular-nums">{affichagePoidsEnStock(l)}</td>
                            <td className={`sticky right-0 z-10 border-l border-gray-200 px-2 py-2 text-xs ${bobineAnalyseDetail === l.id ? 'bg-teal-50' : 'bg-white'}`}>{LIBELLES_LIEU[l.lieu] || l.lieu}</td>
                          </tr>
                          {bobineAnalyseDetail === l.id && (
                            <tr><td colSpan={13} className="bg-blue-50 px-4 py-3">
                              <p className="text-xs font-semibold mb-2">Historique complet — {l.code}{l.numCmdFab ? ` · Cmd fab : ${l.numCmdFab}` : ''}</p>
                              <table className="w-full text-xs">
                                <thead><tr className="text-gray-600"><th className="text-left py-1 pr-3">Date</th><th className="text-left py-1 pr-3">Pointage</th><th className="text-right py-1 pr-3">Poids (kg)</th><th className="text-left py-1 pr-3">Lieu</th><th className="text-left py-1 pr-3">Client</th><th className="text-left py-1">Note</th></tr></thead>
                                <tbody>
                                  {(() => {
                                    const conso = consommationsRetour(l.mvts, l.poidsInitial)
                                    const poidsMvt = poidsLorsMouvements(l.mvts, l.poidsInitial)
                                    return l.mvts.map((m, idx) => (
                                    <Fragment key={m.id}>
                                    <tr className="border-t border-blue-100">
                                      <td className="py-1 pr-3 whitespace-nowrap">{new Date(m.date_mouvement).toLocaleString('fr-FR')}</td>
                                      <td className="py-1 pr-3">{LABELS_TYPE_MOUVEMENT[m.type_mouvement] || m.type_mouvement}</td>
                                      <td className="py-1 pr-3 text-right font-semibold">{poidsAffiche(m, poidsMvt.get(idx)).toFixed(2)}</td>
                                      <td className="py-1 pr-3">{m.lieu_destination || '-'}</td>
                                      <td className="py-1 pr-3">{m.client || '-'}</td>
                                      <td className="py-1">{m.texte_libre || ''}</td>
                                    </tr>
                                    {m.type_mouvement === 'RETOUR_USINE' && conso.has(m.id) && (
                                      <tr className="bg-orange-50 border-t border-orange-100 text-orange-800">
                                        <td className="py-1 pr-3"></td>
                                        <td className="py-1 pr-3 pl-4 font-semibold">↳ Poids consommé par le client</td>
                                        <td className="py-1 pr-3 text-right font-bold">{conso.get(m.id)!.toFixed(2)} kg</td>
                                        <td className="py-1 pr-3" colSpan={3}>
                                          {m.client || m.n_commande_client
                                            ? `${m.client || '-'}${m.n_commande_client ? ` · Cmd ${m.n_commande_client}` : ''}`
                                            : l.numCmdFab ? `Cmd fab ${l.numCmdFab}` : 'Consommation usine'}
                                        </td>
                                      </tr>
                                    )}
                                    </Fragment>
                                    ))
                                  })()}
                                </tbody>
                              </table>
                            </td></tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table></div>)}
                </div>
              )
            })}
          </div>
          )
        }
      </div></div>
    )
  }

  // --- PAGES FONCTIONNELLES ---
  if (currentPage === 'arrivage') return (
    <div className="min-h-screen p-2 sm:p-6"><div className="max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-blue-900">➕ Arrivage - Étape {wizardStep}/3</h1><button onClick={() => { setCurrentPage('autre'); setAutreSection('actions'); setWizardStep(1) }} className="text-red-600">✕</button></div>
      {wizardStep === 1 && (<form onSubmit={handleEtape1} className="space-y-4"><div className="grid grid-cols-1 sm:grid-cols-3 gap-4"><div><label className="block text-sm font-medium mb-1">Code Fournisseur</label><input name="code_fournisseur" maxLength={4} required className="w-full px-4 py-2 border rounded-md uppercase" placeholder="MUGA" /></div><div><label className="block text-sm font-medium mb-1">N° Commande</label><input name="num_commande" maxLength={2} required className="w-full px-4 py-2 border rounded-md" placeholder="05" /></div><div><label className="block text-sm font-medium mb-1">N° Type Produit</label><input name="num_type_produit" maxLength={2} required className="w-full px-4 py-2 border rounded-md" placeholder="12" /></div></div><button type="submit" className="w-full bg-blue-600 text-white py-2 rounded-md">Suivant →</button></form>)}
      {wizardStep === 2 && (<form onSubmit={handleEtape2} className="space-y-4"><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label className="block text-sm font-medium mb-1">Type</label><select name="type_materiel" className="w-full px-4 py-2 border rounded-md"><option value="Fil">Fil</option><option value="Feuillard">Feuillard</option></select></div><div><label className="block text-sm font-medium mb-1">Matière</label><select name="matiere" required className="w-full px-4 py-2 border rounded-md"><option value="">-- Choisir --</option>{itemsMatiere.map(i => (<option key={i.id} value={i.nom}>{i.nom}</option>))}</select></div><div><label className="block text-sm font-medium mb-1">Dureté</label><select name="durete" required className="w-full px-4 py-2 border rounded-md"><option value="">-- Choisir --</option>{itemsDurete.map(i => (<option key={i.id} value={i.nom}>{i.nom}</option>))}</select></div><div><label className="block text-sm font-medium mb-1">Revêtement</label><select name="revetement" required className="w-full px-4 py-2 border rounded-md"><option value="">-- Choisir --</option>{itemsRev.map(i => (<option key={i.id} value={i.nom}>{i.nom}</option>))}</select></div></div><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><div><label className="block text-sm font-medium mb-1">Diamètre (mm)</label><input name="diametre_fil" type="number" step="0.01" className="w-full px-4 py-2 border rounded-md" placeholder="1.20" /></div><div><label className="block text-sm font-medium mb-1">Date</label><input name="date_reception" type="date" required className="w-full px-4 py-2 border rounded-md" /></div></div><div><label className="block text-sm font-medium mb-1">Nb bobines</label><input name="nombre_bobines" type="number" min="1" max="250" defaultValue="1" required className="w-full px-4 py-2 border rounded-md" /></div><div className="flex gap-2"><button type="button" onClick={() => setWizardStep(1)} className="flex-1 bg-gray-300 py-2 rounded-md">← Retour</button><button type="submit" className="flex-1 bg-blue-600 text-white py-2 rounded-md">Suivant →</button></div></form>)}
      {wizardStep === 3 && (<div className="space-y-4"><div className="max-h-96 overflow-y-auto space-y-2">{receptionData.poids_bobines.map((p, i) => (<div key={i} className="flex items-center gap-4"><label className="w-32 text-sm font-medium">Bobine {String(i + 1).padStart(2, '0')}</label><input type="number" step="0.01" value={p || ''} onChange={e => handlePoidsChange(i, e.target.value)} className="flex-1 px-4 py-2 border rounded-md" placeholder="kg" /></div>))}</div><div className="bg-green-50 border border-green-200 rounded-md p-4"><p className="text-lg font-semibold text-green-800">Total : {poidsTotal.toFixed(2)} kg</p></div><div className="flex gap-2"><button onClick={() => setWizardStep(2)} className="flex-1 bg-gray-300 py-2 rounded-md">← Retour</button><button onClick={handleValiderReception} className="flex-1 bg-green-600 text-white py-2 rounded-md">✓ Valider</button></div></div>)}
    </div></div>
  )

  if (currentPage === 'usine') {
    const stock = bobines.filter(b => b.lieu === 'STOCK_PRINCIPAL'); const diams = Array.from(new Set(stock.filter(b => b.reception.type_materiel === 'Fil' && b.reception.diametre_fil).map(b => parseFloat(b.reception.diametre_fil!)))).sort((a, b) => a - b);
    const filt = stock.filter(b => { if (filtreDiametreUsine && b.reception.diametre_fil?.toString() !== filtreDiametreUsine) return false; if (rechercheNomUsine) { const s = rechercheNomUsine.toUpperCase(); if (!b.code_bobine.includes(s) && !b.reception.matiere.includes(s) && !b.reception.durete.includes(s)) return false } return true })
    const pFilt = filt.reduce((a, b) => a + parseFloat(b.poids_actuel.toString()), 0); const pTot = stock.reduce((a, b) => a + parseFloat(b.poids_actuel.toString()), 0)
    return (<div className="min-h-screen p-2 sm:p-6"><div className="max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8"><div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-purple-900">➡️ Vers Usine</h1><button onClick={() => { setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null); setFiltreDiametreUsine(''); setRechercheNomUsine('') }} className="text-red-600">✕</button></div>{!selectedBobine ? (<div className="space-y-4"><button onClick={startScanner} className="w-full bg-blue-600 text-white py-3 rounded-md">📷 Scanner</button><input value={rechercheNomUsine} onChange={e => setRechercheNomUsine(e.target.value)} className="w-full px-4 py-2 border rounded-md" placeholder="🔍 Rechercher..." /><div className="bg-blue-50 border border-blue-200 rounded-md p-3"><label className="block text-sm font-medium mb-2">Filtrer par diamètre</label><div className="flex flex-wrap gap-2"><button onClick={() => setFiltreDiametreUsine('')} className={`px-3 py-1 rounded-md text-sm ${!filtreDiametreUsine ? 'bg-blue-600 text-white' : 'bg-white border'}`}>Tous</button>{diams.map(d => (<button key={d} onClick={() => setFiltreDiametreUsine(d.toString())} className={`px-3 py-1 rounded-md text-sm ${filtreDiametreUsine === d.toString() ? 'bg-blue-600 text-white' : 'bg-white border'}`}>Ø {d} mm</button>))}</div></div><div className="grid grid-cols-2 gap-3"><div className="bg-green-50 border rounded-md p-3 text-center"><p className="text-xs text-gray-600">Poids filtré</p><p className="text-xl font-bold text-green-800">{pFilt.toFixed(2)} kg</p><p className="text-xs text-gray-500">{filt.length} bobine(s)</p></div><div className="bg-gray-50 border rounded-md p-3 text-center"><p className="text-xs text-gray-600">Total stock</p><p className="text-xl font-bold text-gray-800">{pTot.toFixed(2)} kg</p><p className="text-xs text-gray-500">{stock.length} bobine(s)</p></div></div><div className="max-h-96 overflow-y-auto space-y-2">{filt.length === 0 ? <p className="text-center py-4 text-gray-500">Aucune</p> : filt.map(b => { const dim = b.reception.type_materiel === 'Fil' ? `Ø${b.reception.diametre_fil}` : `${b.reception.largeur_feuillard}x${b.reception.longueur_feuillard}`; return (<div key={b.id} onClick={() => setSelectedBobine(b)} className="p-3 border rounded-md hover:bg-purple-50 cursor-pointer flex justify-between"><div><div className="font-mono font-semibold">{b.code_bobine}</div><div className="text-sm text-gray-600">{dim} - {b.reception.matiere}</div></div><div className="font-bold text-green-800">{b.poids_actuel} kg</div></div>) })}</div></div>) : (<div className="space-y-4"><div className="bg-purple-50 border rounded-md p-4"><p className="font-mono font-semibold text-lg">{selectedBobine.code_bobine}</p><p className="text-sm">{selectedBobine.poids_actuel} kg</p></div><input value={numCommandeFabrication} onChange={e => setNumCommandeFabrication(e.target.value)} className="w-full px-4 py-2 border rounded-md" placeholder="N° commande fabrication" /><div className="flex gap-2"><button onClick={() => setSelectedBobine(null)} className="flex-1 bg-gray-300 py-2 rounded-md">← Retour</button><button onClick={handleVersUsine} className="flex-1 bg-green-600 text-white py-2 rounded-md">✓ Valider</button></div></div>)}</div></div>)
  }

  if (currentPage === 'retour_usine') {
    const usine = bobines.filter(b => b.lieu === 'USINE')
    return (<div className="min-h-screen p-2 sm:p-6"><div className="max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8"><div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-indigo-900">🔙 Retour Usine</h1><button onClick={() => { setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null) }} className="text-red-600">✕</button></div>{!selectedBobine ? (<div className="space-y-4"><button onClick={startScanner} className="w-full bg-blue-600 text-white py-3 rounded-md">📷 Scanner</button><div className="max-h-96 overflow-y-auto space-y-2">{usine.map(b => (<div key={b.id} onClick={() => setSelectedBobine(b)} className="p-3 border rounded-md hover:bg-indigo-50 cursor-pointer"><div className="font-mono font-semibold">{b.code_bobine}</div><div className="text-sm text-gray-600">{b.num_commande_fabrication} - {b.poids_actuel} kg sur la bobine</div></div>))}</div></div>) : (<div className="space-y-4"><div className="bg-indigo-50 border rounded-md p-4"><p className="font-mono font-semibold text-lg">{selectedBobine.code_bobine}</p><p className="text-sm">Cmd: {selectedBobine.num_commande_fabrication}</p></div><input type="number" step="0.01" value={poidsRestant} onChange={e => setPoidsRestant(e.target.value)} className="w-full px-4 py-2 border rounded-md" placeholder="0 = terminée" /><p className="text-xs text-gray-500">0 kg = bobine terminée · Poids identique = retour sans consommation</p><button onClick={handleRetourUsine} className="w-full bg-green-600 text-white py-2 rounded-md">✓ Valider</button></div>)}</div></div>)
  }

  if (currentPage === 'retour') {
    const stock = bobines.filter(b => b.lieu === 'STOCK_PRINCIPAL')
    return (<div className="min-h-screen p-2 sm:p-6"><div className="max-w-4xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8"><div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-red-900">🗑️ Mise au rebut</h1><button onClick={() => { setCurrentPage('autre'); setAutreSection('actions'); setSelectedBobine(null) }} className="text-red-600">✕</button></div>{!selectedBobine ? (<div className="space-y-4"><button onClick={startScanner} className="w-full bg-blue-600 text-white py-3 rounded-md">📷 Scanner</button><div className="max-h-96 overflow-y-auto space-y-2">{stock.map(b => (<div key={b.id} onClick={() => setSelectedBobine(b)} className="p-3 border rounded-md hover:bg-red-50 cursor-pointer"><div className="font-mono font-semibold">{b.code_bobine}</div><div className="text-sm text-gray-600">{b.reception.matiere} - {b.poids_actuel} kg</div></div>))}</div></div>) : (<div className="space-y-4"><div className="bg-red-50 border rounded-md p-4"><p className="font-mono font-semibold text-lg">{selectedBobine.code_bobine}</p><p className="text-sm">{selectedBobine.poids_actuel} kg</p></div><button onClick={handleRetourDechet} className="w-full bg-red-600 text-white py-2 rounded-md">✓ Mettre au rebut</button></div>)}</div></div>)
  }

  if (currentPage === 'etat') {
    return (<div className="min-h-screen p-2 sm:p-6"><div className="max-w-5xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8"><div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-green-900">📊 État du stock</h1><button onClick={() => setCurrentPage('home')} className="text-red-600">✕</button></div>
      <div className="flex flex-wrap gap-4 mb-6">
        <div className="bg-blue-50 border rounded-md p-4 flex-1">
          <label className="block text-sm font-medium mb-2">Filtrer par diamètre</label>
          <div className="flex flex-wrap gap-2"><button onClick={() => setDiametreFilter('')} className={`px-4 py-2 rounded-md text-sm ${!diametreFilter ? 'bg-blue-600 text-white' : 'bg-white border'}`}>Tous</button>{diametresDisponibles.map(d => (<button key={d} onClick={() => setDiametreFilter(d.toString())} className={`px-4 py-2 rounded-md text-sm ${diametreFilter === d.toString() ? 'bg-blue-600 text-white' : 'bg-white border'}`}>Ø {d} mm</button>))}</div>
        </div>
        <div className="bg-purple-50 border rounded-md p-4 flex-1">
          <label className="block text-sm font-medium mb-2">Filtrer par lot</label>
          <select value={lotFilter} onChange={e => setLotFilter(e.target.value)} className="w-full px-3 py-2 border rounded-md">
            <option value="all">Tous les lots</option>
            {Object.values(lotsDisponibles).map((l: any) => (<option key={l.id} value={l.id}>{l.nom} ({l.nb_bobines} bobines)</option>))}
          </select>
        </div>
      </div>
      <div className="bg-green-50 border border-green-200 rounded-md p-3 mb-4 flex justify-between items-center">
        <span className="font-semibold text-green-900">📦 Total affiché :</span>
        <span className="text-green-800 font-bold text-lg">{totalPoidsEtat.toFixed(2)} kg <span className="text-sm font-normal text-green-700">({totalNbEtat} bobines)</span></span>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm"><thead className="bg-gray-100"><tr><th className="px-3 py-2 text-left">Dimension</th><th className="px-3 py-2 text-left">Dureté</th><th className="px-3 py-2 text-left">Revêtement</th><th className="px-3 py-2 text-right">Nb bobines</th><th className="px-3 py-2 text-right">Poids total</th><th className="px-3 py-2 text-center">Mouvements</th></tr></thead><tbody>{etatFiltre.length === 0 ? <tr><td colSpan={6} className="text-center py-4 text-gray-500">Aucune donnée</td></tr> : etatFiltre.map((i, idx) => (<tr key={idx} className="border-b hover:bg-gray-50"><td className="px-3 py-2 font-semibold">{i.dimension}</td><td className={`px-3 py-2 ${classeDurete(i.durete)}`}>{i.durete}</td><td className="px-3 py-2" style={couleurRevItem(i.revetement)}>{i.revetement}</td><td className="px-3 py-2 text-right">{i.nb}</td><td className="px-3 py-2 text-right font-bold text-green-800">{i.poids.toFixed(2)} kg</td><td className="px-3 py-2 text-center"><button onClick={() => voirMouvementsProduit(i)} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">📈 Mouvements</button></td></tr>))}</tbody></table></div>
    </div></div>)
  }

  if (showMouvementsProduit) {
    return (
      <div className="min-h-screen p-2 sm:p-6"><div className="max-w-5xl mx-auto bg-white rounded-lg shadow-lg p-3 sm:p-8">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-6"><h1 className="text-lg sm:text-2xl font-bold text-blue-900">📈 Mouvements — {mouvementsProduitTitre}</h1><button onClick={fermerMouvementsProduit} className="text-red-600">✕</button></div>
        {chargementMouvements ? <p className="text-center py-8 text-gray-500">Chargement…</p> : mouvementsProduit.length === 0 ? <p className="text-center py-8 text-gray-500">Aucun mouvement pour ce produit</p> : (
          <div className="overflow-x-auto"><table className="w-full text-xs sm:text-sm">
            <thead className="bg-gray-100"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Bobine</th><th className="px-3 py-2 text-left">Pointage</th><th className="px-3 py-2 text-right">Poids (kg)</th><th className="px-3 py-2 text-left">Lieu</th><th className="px-3 py-2 text-left">Client</th><th className="px-3 py-2 text-left">N° cmd client</th></tr></thead>
            <tbody>{mouvementsProduit.map(m => (
              <tr key={m.id} className="border-b hover:bg-gray-50">
                <td className="px-3 py-2 text-xs whitespace-nowrap">{new Date(m.date_mouvement).toLocaleString('fr-FR')}</td>
                <td className="px-3 py-2 font-mono">{m.code_bobine}</td>
                <td className="px-3 py-2">{LABELS_TYPE_MOUVEMENT[m.type_mouvement] || m.type_mouvement}</td>
                <td className="px-3 py-2 text-right font-semibold">{parseFloat(m.poids_mouvement).toFixed(2)}</td>
                <td className="px-3 py-2 text-xs">{m.lieu_destination || '-'}</td>
                <td className="px-3 py-2 text-xs">{m.client || '-'}</td>
                <td className="px-3 py-2 text-xs">{m.n_commande_client || '-'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="mt-4 flex gap-2">
          <button onClick={() => telechargerCSV(`mouvements_produit_${mouvementsProduitTitre.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`, [
            ['Date', 'Code Bobine', 'Type de pointage', 'Poids pointé (kg)', 'Lieu', 'Client', 'N° commande client', 'Note'],
            ...mouvementsProduit.map(m => [
              new Date(m.date_mouvement).toLocaleString('fr-FR'), m.code_bobine,
              LABELS_TYPE_MOUVEMENT[m.type_mouvement] || m.type_mouvement,
              String(m.poids_mouvement), m.lieu_destination || '', m.client || '', m.n_commande_client || '', m.texte_libre || ''
            ])
          ])} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md text-sm">📥 Exporter en CSV</button>
          <button onClick={fermerMouvementsProduit} className="bg-gray-300 px-4 py-2 rounded-md text-sm">← Retour</button>
        </div>
      </div></div>
    )
  }

  return null
}
