import { useEffect, useMemo, useRef, useState } from 'react';

/* ------------------------------------------------------------------ */
/* Datos del reporte                                                  */
/* ------------------------------------------------------------------ */

export type ReportRow = {
  id: string;
  turno: string;
  fechaTurno: string;
  patio: 'RFS 1' | 'RFS 2' | 'RFS 3';
  tipoOperacion: 'IMPORTACION' | 'EXPORTACION';
  contenedor: string;
  clasificacion: 'DRY' | 'REEFER' | 'OPEN TOP' | 'FLAT RACK' | 'TANK';
  naviera: string;
  navieraTransfer: string;
  embarcadoTerminal: 'SI' | 'NO';
  naveEmbarque: string;
  movimiento: string;
  /** Indica si el contenedor tiene daños registrados (afecta secciones del DMS y EIR). */
  tieneDano: boolean;
};

const NAVIERAS = ['ONE', 'MAERSK', 'MSC', 'EVERGREEN', 'COSCO', 'HAPAG', 'CMA CGM', 'ZIM', 'YANG MING'];
const NAV_TRANSFER = ['—', '—', '—', 'SCASEAS-MARINE LINES', 'OCEAN ALLIANCE', '—'];

function makeRow(i: number): ReportRow {
  const patios = ['RFS 1', 'RFS 1', 'RFS 3', 'RFS 3'] as const;
  const ops = ['IMPORTACION', 'EXPORTACION'] as const;
  const movN = 1125565 + i;
  const turnoPrefix = ['TI2', 'TI3', 'TIS', 'TI7', 'TIA'][i % 5];
  const naviera = NAVIERAS[i % NAVIERAS.length];
  const codigos = ['TCNU8841092', 'CMUC1837476', 'MSCU1837464', 'TCKU3829210', 'TGHU0394215', 'EVRU2738471', 'CSNU1029342', 'TGCU8273611', 'TKLU8273442', 'CXDU2837647', 'BMOU2839462', 'GVCU3825104'];
  const patio = patios[i % patios.length];
  const op = ops[i % ops.length];
  const isReefer = patio === 'RFS 1';
  return {
    id: String(i + 1),
    turno: `${turnoPrefix}-${String(movN).padStart(10, '0')}`,
    fechaTurno: '8/5/2026 6:00 a.m.',
    patio,
    tipoOperacion: op,
    contenedor: codigos[i % codigos.length],
    clasificacion: isReefer ? 'REEFER' : 'DRY',
    naviera,
    navieraTransfer: NAV_TRANSFER[i % NAV_TRANSFER.length],
    embarcadoTerminal: op === 'EXPORTACION' && i % 4 === 0 ? 'SI' : 'NO',
    naveEmbarque: op === 'EXPORTACION' && i % 4 === 0 ? 'MN SEABOARD VOYAGER' : '—',
    movimiento: String(movN),
    tieneDano: i % 5 === 2,
  };
}

/* Las primeras filas reflejan los EIR de muestra (uno por combinación). */
const ALL_ROWS: ReportRow[] = [
  {
    id: 'r1',
    turno: 'TI3-0001125559',
    fechaTurno: '8/5/2026 6:45 a.m.',
    patio: 'RFS 1',
    tipoOperacion: 'IMPORTACION',
    contenedor: 'FSCU5961205',
    clasificacion: 'REEFER',
    naviera: 'ONE',
    navieraTransfer: '—',
    embarcadoTerminal: 'NO',
    naveEmbarque: '—',
    movimiento: '1125559',
    tieneDano: false,
  },
  {
    id: 'r2',
    turno: 'TI2-0001125538',
    fechaTurno: '8/5/2026 5:34 a.m.',
    patio: 'RFS 1',
    tipoOperacion: 'EXPORTACION',
    contenedor: 'SMLU5469620',
    clasificacion: 'REEFER',
    naviera: 'SEABOARD MARINE LINE',
    navieraTransfer: '—',
    embarcadoTerminal: 'SI',
    naveEmbarque: 'MN SEABOARD VOYAGER',
    movimiento: '1125538',
    tieneDano: false,
  },
  {
    id: 'r3',
    turno: 'TI3-0001125533',
    fechaTurno: '8/5/2026 5:10 a.m.',
    patio: 'RFS 3',
    tipoOperacion: 'IMPORTACION',
    contenedor: 'TRHU5475667',
    clasificacion: 'DRY',
    naviera: 'ONE',
    navieraTransfer: '—',
    embarcadoTerminal: 'NO',
    naveEmbarque: '—',
    movimiento: '1125533',
    tieneDano: false,
  },
  {
    id: 'r4',
    turno: 'TI3-0001125540',
    fechaTurno: '8/5/2026 5:39 a.m.',
    patio: 'RFS 3',
    tipoOperacion: 'EXPORTACION',
    contenedor: 'FTAU1603159',
    clasificacion: 'DRY',
    naviera: 'ONE',
    navieraTransfer: '—',
    embarcadoTerminal: 'SI',
    naveEmbarque: 'SERENITY',
    movimiento: '1125540',
    tieneDano: false,
  },
  /* RFS 1 / Reefer / Importación con daños registrados (NO OPERATIVO · DAÑO 2). */
  {
    id: 'r5',
    turno: 'TI3-0001125564',
    fechaTurno: '8/5/2026 7:08 a.m.',
    patio: 'RFS 1',
    tipoOperacion: 'IMPORTACION',
    contenedor: 'TCLU1358846',
    clasificacion: 'REEFER',
    naviera: 'ONE',
    navieraTransfer: '—',
    embarcadoTerminal: 'NO',
    naveEmbarque: '—',
    movimiento: '1125564',
    tieneDano: true,
  },
  ...Array.from({ length: 16 }, (_, i) => makeRow(i)),
];

/* ------------------------------------------------------------------ */
/* Filtros / sidebar                                                   */
/* ------------------------------------------------------------------ */

type Filters = {
  desde: string;
  hasta: string;
  naviera: string;
  patio: string;
  clasificacion: string;
  tipoOperacion: string;
};

const DEFAULT_FILTERS: Filters = {
  desde: '2026-05-08',
  hasta: '2026-05-08',
  naviera: 'all',
  patio: 'RFS 1',
  clasificacion: 'all',
  tipoOperacion: 'all',
};

function Sidebar({ filters, setFilters }: { filters: Filters; setFilters: (f: Filters) => void }) {
  const [searchType, setSearchType] = useState<'contenedor' | 'booking' | 'turno' | 'itinerario'>('contenedor');
  const [searchTerm, setSearchTerm] = useState('');

  return (
    <aside className="rg-sidebar">
      <section className="rg-side-card">
        <header className="rg-side-head"><span>🔍</span>FILTROS</header>
        <div className="rg-side-body">
          <label>Desde<input type="date" value={filters.desde} onChange={(e) => setFilters({ ...filters, desde: e.target.value })} /></label>
          <label>Hasta<input type="date" value={filters.hasta} onChange={(e) => setFilters({ ...filters, hasta: e.target.value })} /></label>
          <label>idNaviera
            <select value={filters.naviera} onChange={(e) => setFilters({ ...filters, naviera: e.target.value })}>
              <option value="all">Todas las Navieras</option>
              {NAVIERAS.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>idPatio
            <select value={filters.patio} onChange={(e) => setFilters({ ...filters, patio: e.target.value })}>
              <option value="RFS 1">RFS 1</option>
              <option value="RFS 2">RFS 2</option>
              <option value="RFS 3">RFS 3</option>
            </select>
          </label>
          <label>Clasificación
            <select value={filters.clasificacion} onChange={(e) => setFilters({ ...filters, clasificacion: e.target.value })}>
              <option value="all">Todas</option>
              <option value="DRY">DRY</option>
              <option value="REEFER">REEFER</option>
              <option value="OPEN TOP">OPEN TOP</option>
              <option value="FLAT RACK">FLAT RACK</option>
            </select>
          </label>
          <label>Tipo Operación
            <select value={filters.tipoOperacion} onChange={(e) => setFilters({ ...filters, tipoOperacion: e.target.value })}>
              <option value="all">All</option>
              <option value="importacion">Importación</option>
              <option value="exportacion">Exportación</option>
              <option value="vacio">Vacío</option>
            </select>
          </label>
          <button type="button" className="rg-btn rg-btn-primary rg-btn-block">Filtrar</button>
        </div>
      </section>

      <section className="rg-side-card">
        <header className="rg-side-head"><span>🔎</span>BUSCADORES</header>
        <div className="rg-side-body">
          <label>Término
            <input type="text" placeholder="Buscar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          </label>
          <fieldset className="rg-radio">
            <legend>Buscar Por</legend>
            {(['contenedor', 'booking', 'turno', 'itinerario'] as const).map((opt) => (
              <label key={opt}>
                <input type="radio" name="rg-buscar" checked={searchType === opt} onChange={() => setSearchType(opt)} />
                <span>{opt.charAt(0).toUpperCase() + opt.slice(1)}</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="rg-btn rg-btn-primary rg-btn-block">Buscar</button>
        </div>
      </section>

      <section className="rg-side-card">
        <header className="rg-side-head"><span>⚙</span>OPCIONES RELACIONADAS</header>
        <div className="rg-side-body">
          <div className="rg-related">
            <strong>⚠ Generar Descarga de Reporte General</strong>
            <span>Opción para generar consultas mayores a 7 días de oposición.</span>
          </div>
          <div className="rg-related">
            <strong>📦 Reporte de Stock</strong>
            <span>Reporte para consultar stock actual en el sistema.</span>
          </div>
        </div>
      </section>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Acciones dropdown                                                   */
/* ------------------------------------------------------------------ */

type MenuLeaf = {
  kind: 'leaf';
  id: string;
  icon: string;
  iconClass?: string;
  label: string;
  action: () => void;
  danger?: boolean;
};
type MenuGroup = {
  kind: 'group';
  id: string;
  icon: string;
  iconClass?: string;
  label: string;
  children: MenuLeaf[];
};
type MenuNode = MenuLeaf | MenuGroup;

function ActionsMenu({
  row,
  onOpenFotos,
  onOpenEir,
  onDownloadEirPdf,
}: {
  row: ReportRow;
  onOpenFotos: (r: ReportRow) => void;
  onOpenEir: (r: ReportRow) => void;
  onDownloadEirPdf: (r: ReportRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  const closeAll = () => { setOpen(false); setOpenGroup(null); };

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeAll();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAll(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const tree: MenuNode[] = [
    {
      kind: 'group', id: 'eir', icon: '📄', iconClass: 'ic-blue', label: 'Opciones de EIR',
      children: [
        { kind: 'leaf', id: 'eir-prev', icon: '👁', iconClass: 'ic-cyan', label: 'Previsualizar EIR', action: () => onOpenEir(row) },
        { kind: 'leaf', id: 'eir-pdf',  icon: '⬇', iconClass: 'ic-red',  label: 'Descargar EIR (PDF)', action: () => onDownloadEirPdf(row) },
        { kind: 'leaf', id: 'eir-nofo', icon: '⬇', iconClass: 'ic-blue', label: 'Descargar EIR sin fotos', action: () => alert(`Descargar EIR sin fotos ${row.movimiento}`) },
      ],
    },
    {
      kind: 'group', id: 'edi', icon: '✈', iconClass: 'ic-cyan', label: 'Opciones de EDI',
      children: [
        { kind: 'leaf', id: 'edi-send', icon: '↗', iconClass: 'ic-blue', label: 'Enviar EDI',    action: () => alert(`Enviar EDI ${row.contenedor}`) },
        { kind: 'leaf', id: 'edi-down', icon: '↘', iconClass: 'ic-cyan', label: 'Descargar EDI', action: () => alert(`Descargar EDI ${row.contenedor}`) },
      ],
    },
    {
      kind: 'group', id: 'op', icon: '⚙', iconClass: 'ic-gray', label: 'Opciones de Operación',
      children: [
        { kind: 'leaf', id: 'op-ver-sellos',   icon: '●', iconClass: 'ic-yellow', label: 'Ver Sellos',                  action: () => alert(`Ver sellos ${row.contenedor}`) },
        { kind: 'leaf', id: 'op-edit-sellos',  icon: '✎', iconClass: 'ic-orange', label: 'Editar Sellos',               action: () => alert(`Editar sellos ${row.contenedor}`) },
        { kind: 'leaf', id: 'op-fotos',        icon: '🖼', iconClass: 'ic-purple', label: 'Fotos y Videos',              action: () => onOpenFotos(row) },
        { kind: 'leaf', id: 'op-download-all', icon: '⬇', iconClass: 'ic-blue',   label: 'Descargar todas las fotos',   action: () => alert(`Descargar todas las fotos ${row.contenedor}`) },
        { kind: 'leaf', id: 'op-log',          icon: '⌚', iconClass: 'ic-red',    label: 'Log',                         action: () => alert(`Log ${row.contenedor}`) },
      ],
    },
  ];

  return (
    <div className="rg-actions-wrap" ref={ref}>
      <button type="button" className="rg-row-btn rg-row-btn-actions" onClick={() => { setOpen((v) => !v); setOpenGroup(null); }}>
        Acciones <span className="rg-caret">▾</span>
      </button>
      {open ? (
        <div className="rg-menu" role="menu">
          {tree.map((node) => (
            node.kind === 'leaf' ? (
              <button
                key={node.id}
                type="button"
                role="menuitem"
                className={node.danger ? 'danger' : ''}
                onClick={() => { closeAll(); node.action(); }}
                onMouseEnter={() => setOpenGroup(null)}
              >
                <span className={`rg-menu-ico ${node.iconClass ?? ''}`} aria-hidden>{node.icon}</span>
                <span className="rg-menu-lbl">{node.label}</span>
              </button>
            ) : (
              <div
                key={node.id}
                className={`rg-menu-group ${openGroup === node.id ? 'is-open' : ''}`}
                onMouseEnter={() => setOpenGroup(node.id)}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={openGroup === node.id}
                  onClick={() => setOpenGroup((g) => g === node.id ? null : node.id)}
                >
                  <span className={`rg-menu-ico ${node.iconClass ?? ''}`} aria-hidden>{node.icon}</span>
                  <span className="rg-menu-lbl">{node.label}</span>
                  <span className="rg-menu-arrow" aria-hidden>›</span>
                </button>
                {openGroup === node.id ? (
                  <div className="rg-submenu" role="menu">
                    {node.children.map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        role="menuitem"
                        className={child.danger ? 'danger' : ''}
                        onClick={() => { closeAll(); child.action(); }}
                      >
                        <span className={`rg-menu-ico ${child.iconClass ?? ''}`} aria-hidden>{child.icon}</span>
                        <span className="rg-menu-lbl">{child.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla principal                                                  */
/* ------------------------------------------------------------------ */

export default function ReportScreen({
  onOpenFotos,
  onOpenEir,
  onDownloadEirPdf,
}: {
  onOpenFotos: (row: ReportRow) => void;
  onOpenEir: (row: ReportRow) => void;
  onDownloadEirPdf: (row: ReportRow) => void;
}) {
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    let r = ALL_ROWS;
    if (filters.naviera !== 'all') r = r.filter((x) => x.naviera === filters.naviera);
    if (filters.clasificacion !== 'all') r = r.filter((x) => x.clasificacion === filters.clasificacion);
    if (filters.tipoOperacion === 'importacion') r = r.filter((x) => x.tipoOperacion === 'IMPORTACION');
    if (filters.tipoOperacion === 'exportacion') r = r.filter((x) => x.tipoOperacion === 'EXPORTACION');
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter((x) => x.contenedor.toLowerCase().includes(q) || x.turno.toLowerCase().includes(q) || x.movimiento.includes(q));
    }
    return r.slice(0, pageSize);
  }, [filters, pageSize, search]);

  return (
    <div className="rg-screen">
      <header className="rg-topbar">
        <span className="rg-brand"><span className="rg-flag" /> RFS — DMS Ecuador</span>
        <span className="rg-tab">☰ Menú</span>
        <span className="rg-tab active">Ambiente: Producción</span>
        <span className="rg-spacer" />
        <button type="button" className="rg-link">📊 Monitor Servicios</button>
        <span className="rg-user">👤 Bienvenido, apptelink</span>
      </header>

      <h1 className="rg-page-title">Reporte General de Contenedores</h1>

      <div className="rg-layout">
        <Sidebar filters={filters} setFilters={setFilters} />

        <main className="rg-main">
          <div className="rg-toolbar">
            <button type="button" className="rg-btn rg-btn-primary">📥 Generar Descarga Reporte General</button>
            <span className="rg-tool-spacer" />
            <button type="button" className="rg-btn rg-btn-success">📊 Descargar a Excel</button>
            <button type="button" className="rg-btn rg-btn-cyan">📋 Copiar al portapapeles</button>
          </div>

          <div className="rg-tableTools">
            <div className="rg-show">
              Show
              <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
                {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
              entries
            </div>
            <div className="rg-search">
              Search:
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          <div className="rg-table-wrap">
            <table className="rg-table">
              <thead>
                <tr>
                  <th className="rg-th-actions">—</th>
                  <th>Turno</th>
                  <th>Fecha y Hora del turno</th>
                  <th>Patio</th>
                  <th>Tipo Operación</th>
                  <th>Contenedor</th>
                  <th>Clasificación/Conformidad</th>
                  <th>Naviera</th>
                  <th>Naviera de Transferencia</th>
                  <th>Embarcado en Terminal</th>
                  <th>Nave de Embarque</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.id === 'featured' ? 'rg-featured' : ''}>
                    <td className="rg-td-actions">
                      <button type="button" className="rg-row-btn rg-row-btn-cyan" onClick={() => onOpenFotos(r)}>
                        🖼 Cargar Fotos
                      </button>
                      <button type="button" className="rg-row-btn rg-row-btn-red" onClick={() => onDownloadEirPdf(r)}>
                        📄 Descargar EIR
                      </button>
                      <button type="button" className="rg-row-btn rg-row-btn-blue" onClick={() => alert(`Descargar EIR sin fotos: ${r.contenedor}`)}>
                        📄 Descargar EIR sin Fotos
                      </button>
                      <ActionsMenu row={r} onOpenFotos={onOpenFotos} onOpenEir={onOpenEir} onDownloadEirPdf={onDownloadEirPdf} />
                    </td>
                    <td className="mono">{r.turno}</td>
                    <td>{r.fechaTurno}</td>
                    <td><span className="rg-pill">{r.patio}</span></td>
                    <td>
                      <span className={`rg-op-pill ${r.tipoOperacion === 'IMPORTACION' ? 'imp' : 'exp'}`}>
                        {r.tipoOperacion === 'IMPORTACION' ? '⤓ Importación' : '⤴ Exportación'}
                      </span>
                      {r.tieneDano ? <span className="rg-dmg-flag" title="Contenedor con daños registrados">⚠ Daño</span> : null}
                    </td>
                    <td className="mono"><a className="rg-link-inline" onClick={() => onOpenFotos(r)}>{r.contenedor}</a></td>
                    <td>{r.clasificacion}</td>
                    <td>{r.naviera}</td>
                    <td className="muted">{r.navieraTransfer}</td>
                    <td>
                      <span className={`rg-yn ${r.embarcadoTerminal === 'SI' ? 'yes' : 'no'}`}>{r.embarcadoTerminal}</span>
                    </td>
                    <td className="muted">{r.naveEmbarque}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <footer className="rg-footer">
            Mostrando {rows.length} de {ALL_ROWS.length} registros · {filters.patio} · {filters.desde} a {filters.hasta}
          </footer>
        </main>
      </div>
    </div>
  );
}
