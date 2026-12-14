import { useEffect, useState, useMemo, useRef } from "react";
import { expeditionMatchesSearch } from '../utils/search';
import { useNavigate } from "react-router-dom";
import * as XLSX from 'xlsx';
import {
  PDF_COLORS, formatPDFNumber, formatPDFPercent,
  startReport, drawKpis, drawSectionTitle, drawBreakdown, drawFigures, drawTable, finishReport,
} from '../utils/pdfReport';
import { useAccounting } from "../hooks/useAccounting";
import { useAgency } from "../hooks/useAgency";
import { useAuth } from "../hooks/useAuth";
import { useWebSocket } from "../hooks/useWebSocket";
import { showToast } from "../utils/toast";
import { getCurrencyLabel } from "../utils/format";
import { 
  ArrowPathIcon, 
  MagnifyingGlassIcon, 
  BanknotesIcon,
  TruckIcon,
  BuildingOfficeIcon,
  XMarkIcon,
  InformationCircleIcon,
  ReceiptPercentIcon,
  CheckCircleIcon,
  ShoppingBagIcon,
  UserIcon,
  MapPinIcon,
  ChevronRightIcon,
  InboxIcon,
  ArrowDownLeftIcon,
  ChevronDownIcon,
  DocumentArrowDownIcon,
  TableCellsIcon,
  CreditCardIcon,
  CalendarIcon,
  ArrowTrendingUpIcon
} from "@heroicons/react/24/outline";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { getCountryName } from "../utils/countries";
import PageHeader from "../components/ui/PageHeader";
import ConvertedAmount from "../components/common/ConvertedAmount";
import FluxFinanciersSection from "../components/paiements/FluxFinanciersSection";

const Comptabilite = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const { data, summary, status, loadAccounting, lastFilters } = useAccounting();
  const { fetchAgencyData, data: agencyData } = useAgency();

  // ========== WEBSOCKET INTEGRATION ==========
  useWebSocket(
    currentUser?.agence_id,
    {
      onExpeditionPaymentConfirmed: (data, meta) => {
        console.log('💰 [Comptabilité] Paiement(s) confirmé(s):', meta.count);
        showToast(`💰 ${meta.count} nouveau(x) paiement(s) enregistré(s)`, 'success');
        // Recharger les données comptables
        loadAccounting({
          date_debut: dateDebut,
          date_fin: dateFin
        });
      },
      
      onExpeditionFraisUpdated: (data, meta) => {
        console.log('💵 [Comptabilité] Frais annexes mis à jour:', meta.count);
        showToast(`Frais annexes mis à jour pour ${meta.count} expédition(s)`, 'info');
        loadAccounting({
          date_debut: dateDebut,
          date_fin: dateFin
        });
      },
      
      onTarifsUpdated: (data, meta) => {
        console.log('💲 [Comptabilité] Tarifs mis à jour:', meta.model);
        showToast('⚠️ Les tarifs ont été mis à jour. Certains montants pourraient être recalculés.', 'warning');
        // Note: Pour la comptabilité, les tarifs déjà appliqués ne changent pas
        // mais on informe l'utilisateur pour transparence
      }
    },
    !!currentUser?.agence_id
  );

  // Helper to get today's date in YYYY-MM-DD
  const getTodayDate = () => new Date().toISOString().split('T')[0];

  // Helper to get first day of current month in YYYY-MM-DD
  const getFirstDayOfMonth = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  };

  const [dateDebut, setDateDebut] = useState(() => {
    const saved = sessionStorage.getItem('accounting_date_debut');
    return saved || lastFilters?.date_debut || getFirstDayOfMonth();
  });
  const [dateFin, setDateFin] = useState(() => {
    const saved = sessionStorage.getItem('accounting_date_fin');
    return saved || lastFilters?.date_fin || getTodayDate();
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedExpedition, setSelectedExpedition] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [accountingScope, setAccountingScope] = useState('international'); // international, interville
  const [dateRange, setDateRange] = useState('jour'); // jour, semaine, mois, annee
  const dropdownRef = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsExportDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (dateDebut) sessionStorage.setItem('accounting_date_debut', dateDebut);
    if (dateFin) sessionStorage.setItem('accounting_date_fin', dateFin);
    
    loadAccounting({
      date_debut: dateDebut,
      date_fin: dateFin
    });
  }, [dateDebut, dateFin, loadAccounting]);

  useEffect(() => {
    fetchAgencyData();
  }, [fetchAgencyData]);

  const formatDate = (dateString, showTime = false) => {
    if (!dateString) return "n/a";
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...(showTime && { hour: '2-digit', minute: '2-digit' })
    });
  };

  const getStatusStyle = (status) => {
    switch (status) {
      case 'paye': return 'bg-emerald-50 text-emerald-700 border-emerald-100';
      case 'en_attente': return 'bg-amber-50 text-amber-700 border-amber-100';
      default: return 'bg-slate-50 text-slate-700 border-slate-100';
    }
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'paye': return 'Payé';
      case 'en_attente': return 'En attente';
      default: return status || 'Inconnu';
    }
  };

  // Distinguer rapidement le type d'expédition dans le journal - même
  // libellés que ExpeditionsPremium.jsx, couleurs dédiées par type.
  const getTypeLabel = (type) => {
    switch (type) {
      case 'simple': return 'Simple';
      case 'groupage_dhd_aerien': return 'DHD Aérien';
      case 'groupage_dhd_maritine': return 'DHD Maritime';
      case 'groupage_afrique': return 'Afrique';
      case 'groupage_ca': return 'CA';
      case 'interville': return 'Interville';
      default: return type || 'Inconnu';
    }
  };

  const getTypeStyle = (type) => {
    switch (type) {
      case 'simple': return 'bg-blue-50 text-blue-700 border-blue-100';
      case 'groupage_dhd_aerien': return 'bg-sky-50 text-sky-700 border-sky-100';
      case 'groupage_dhd_maritine': return 'bg-cyan-50 text-cyan-700 border-cyan-100';
      case 'groupage_afrique': return 'bg-amber-50 text-amber-700 border-amber-100';
      case 'groupage_ca': return 'bg-violet-50 text-violet-700 border-violet-100';
      case 'interville': return 'bg-pink-50 text-pink-700 border-pink-100';
      default: return 'bg-slate-50 text-slate-700 border-slate-100';
    }
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('fr-FR').format(amount || 0);
  };

  const filteredData = useMemo(() => {
    let result = Array.isArray(data) ? data : [];
    
    if (searchQuery) {
      const lowerQuery = searchQuery.toLowerCase();
      result = result.filter(item => 
        expeditionMatchesSearch(item, lowerQuery)
      );
    }
    
    if (statusFilter) {
      result = result.filter(item => item.statut_paiement === statusFilter);
    }

    result = result.filter(item =>
      accountingScope === 'interville'
        ? item.type_expedition === 'interville'
        : item.type_expedition !== 'interville'
    );

    return result;
  }, [data, searchQuery, statusFilter, accountingScope]);

  // Comptabilité International et Interville sont deux périmètres distincts :
  // le résumé du backend (`summary.potential`) agrège toute la période sans
  // distinguer le type, donc on recalcule les totaux localement à partir des
  // expéditions déjà filtrées par scope pour que les chiffres affichés
  // correspondent réellement à l'onglet actif.
  const scopedSummary = useMemo(() => {
    const totals = {
      total_client_due: 0,
      total_agence: 0,
      total_backoffice: 0,
      total_livreur: 0,
      total_cash_received: 0,
      details_agence: {
        marge_prestation: 0,
        trajet_depart: 0,
        trajet_arrivee: 0,
        com_enlevement: 0,
        com_emballage: 0,
        com_livraison: 0,
        com_retard: 0,
        retenue_parrainage: 0
      }
    };

    filteredData.forEach(item => {
      const acc = item.accounting_details || {};
      const com = item.commission_details || {};
      const agenceTotal = parseFloat(acc.agence_depart || 0) + parseFloat(acc.agence_arrivee || 0);
      const backofficeTotal = parseFloat(acc.backoffice_depart || 0) + parseFloat(acc.backoffice_arrivee || 0);
      const livreurTotal = parseFloat(acc.livreur_depart || 0) + parseFloat(acc.livreur_arrivee || 0);

      totals.total_client_due += parseFloat(acc.total_client_due || 0);
      totals.total_agence += agenceTotal;
      totals.total_backoffice += backofficeTotal;
      totals.total_livreur += livreurTotal;
      if (item.statut_paiement === 'paye') {
        totals.total_cash_received += parseFloat(acc.total_client_due || 0);
      }

      if (item.type_expedition === 'interville') {
        totals.details_agence.trajet_depart += parseFloat(com.trajet_interville?.agence_depart || 0);
        totals.details_agence.trajet_arrivee += parseFloat(com.trajet_interville?.agence_arrivee || 0);
      } else {
        totals.details_agence.marge_prestation += parseFloat(item.montant_prestation || 0);
      }
      // Enlèvement/emballage/livraison existent aussi bien pour
      // l'international que pour l'interville (livraison à domicile), donc
      // toujours cumulés. Retard n'existe pas en interville (pas de délai de
      // passage par le backoffice) : com.retard.agence y vaut toujours 0
      // côté backend, cumulé sans condition ici par simplicité.
      totals.details_agence.com_enlevement += parseFloat(com.enlevement?.agence || 0);
      totals.details_agence.com_emballage += parseFloat(com.emballage?.agence || 0);
      totals.details_agence.com_livraison += parseFloat(com.livraison?.agence || 0);
      totals.details_agence.com_retard += parseFloat(com.retard?.agence || 0);
      totals.details_agence.retenue_parrainage += parseFloat(com.parrainage?.montant || 0);
    });

    return { potential: totals, real: { total_cash_received: totals.total_cash_received } };
  }, [filteredData]);

  // Solde emballage : ventes groupées par date (seulement expéditions avec frais_emballage > 0)
  const emballageByDay = useMemo(() => {
    const days = {};
    filteredData.forEach(item => {
      const montant = parseFloat(item.frais_emballage || 0);
      if (montant <= 0) return;
      const jour = formatDate(item.created_at);
      if (!days[jour]) days[jour] = { jour, items: [], total: 0, totalCommAgence: 0 };
      days[jour].items.push(item);
      days[jour].total += montant;
      days[jour].totalCommAgence += parseFloat(item.commission_details?.emballage?.agence || 0);
    });
    return Object.values(days).sort((a, b) => a.jour.localeCompare(b.jour));
  }, [filteredData]);

  const totalEmballage = useMemo(() =>
    emballageByDay.reduce((s, d) => s + d.total, 0), [emballageByDay]);

  const totalCommEmballageAgence = useMemo(() =>
    emballageByDay.reduce((s, d) => s + d.totalCommAgence, 0), [emballageByDay]);

  const [emballageExpanded, setEmballageExpanded] = useState(false);

  // Données pour le graphique d'évolution du CA (basé sur les vraies données)
  const revenueEvolution = useMemo(() => {
    if (!filteredData || filteredData.length === 0) return [];

    // Grouper les expéditions par période
    const grouped = {};

    filteredData.forEach(exp => {
      if (!exp.created_at) return;
      
      const date = new Date(exp.created_at);
      let key = '';

      if (dateRange === 'jour') {
        // Grouper par jour de la semaine
        const days = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
        key = days[date.getDay()];
      } else if (dateRange === 'semaine') {
        // Grouper par semaine du mois
        const weekOfMonth = Math.ceil(date.getDate() / 7);
        key = `S${weekOfMonth}`;
      } else if (dateRange === 'mois') {
        // Grouper par mois
        const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
        key = months[date.getMonth()];
      } else if (dateRange === 'annee') {
        // Grouper par année
        key = date.getFullYear().toString();
      }

      if (!grouped[key]) {
        grouped[key] = {
          ca: 0,
          commission: 0,
          count: 0
        };
      }

      grouped[key].ca += exp.accounting_details?.total_client_due || 0;
      grouped[key].commission += (
        (parseFloat(exp.accounting_details?.agence_depart || 0)) + 
        (parseFloat(exp.accounting_details?.agence_arrivee || 0))
      );
      grouped[key].count += 1;
    });

    // Créer le tableau de données pour le graphique
    // Trier selon la période
    let sortedKeys = Object.keys(grouped);

    if (dateRange === 'jour') {
      const dayOrder = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
      sortedKeys = sortedKeys.sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b));
    } else if (dateRange === 'semaine') {
      sortedKeys = sortedKeys.sort((a, b) => {
        const numA = parseInt(a.replace('S', ''));
        const numB = parseInt(b.replace('S', ''));
        return numA - numB;
      });
    } else if (dateRange === 'mois') {
      const monthOrder = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
      sortedKeys = sortedKeys.sort((a, b) => monthOrder.indexOf(a) - monthOrder.indexOf(b));
    } else if (dateRange === 'annee') {
      sortedKeys = sortedKeys.sort();
    }

    return sortedKeys.map(key => ({
      periode: key,
      ca: Math.round(grouped[key].ca),
      commission: Math.round(grouped[key].commission),
      count: grouped[key].count
    }));
  }, [dateRange, filteredData]);

  // Statistiques des destinations
  const destinationStats = useMemo(() => {
    const stats = {};
    filteredData.forEach(exp => {
      const dest = getCountryName(exp.code_pays_destination) || exp.pays_destination || 'Inconnu';
      if (!stats[dest]) {
        stats[dest] = {
          destination: dest,
          expeditions: 0,
          ca: 0
        };
      }
      stats[dest].expeditions += 1;
      stats[dest].ca += exp.accounting_details?.total_client_due || 0;
    });
    
    return Object.values(stats)
      .sort((a, b) => b.ca - a.ca)
      .slice(0, 10);
  }, [filteredData]);

  const handleRowClick = (expedition) => {
    setSelectedExpedition(expedition);
    setIsModalOpen(true);
  };

  const handleExportExcel = () => {
    setIsExportDropdownOpen(false);
    if (!filteredData || filteredData.length === 0) return;

    // Prepare data for Excel
    const dataToExport = filteredData.map(item => ({
      "Référence": item.reference,
      "Expéditeur": item.expediteur?.nom_prenom || "---",
      "Destinataire": item.destinataire?.nom_prenom || "---",
      [`Montant Total (${getCurrencyLabel()})`]: item.accounting_details?.total_client_due || 0,
      "Commission Agence": item.accounting_details?.agence || 0,
      "Part Backoffice / HUB": item.accounting_details?.backoffice || 0,
      "Part Livreur": item.accounting_details?.livreur || 0,
      "Frais Base": item.montant_base || 0,
      "Enlèvement": item.frais_enlevement_domicile || 0,
      "Livraison": item.frais_livraison_domicile || 0,
      "Emballage": item.frais_emballage || 0,
      "Annexes/Assurance": item.frais_annexes || 0,
      "Com. Enlèvement Agence": item.commission_details?.enlevement?.agence || 0,
      "Com. Emballage Agence": item.commission_details?.emballage?.agence || 0,
      "Com. Livraison Agence": item.commission_details?.livraison?.agence || 0,
      "Com. Retard Agence": item.commission_details?.retard?.agence || 0,
      "Statut Paiement": getStatusLabel(item.statut_paiement),
      "Date": formatDate(item.created_at, true)
    }));

    // Add summary row with details_agence
    const summaryRow = {
      "Référence": "TOTAL PÉRIODE",
      "Expéditeur": "",
      "Destinataire": "",
      [`Montant Total (${getCurrencyLabel()})`]: summary.potential?.total_client_due || 0,
      "Commission Agence": summary.potential?.total_agence || 0,
      "Part Backoffice / HUB": summary.potential?.total_backoffice || 0,
      "Part Livreur": summary.potential?.total_livreur || 0,
      "Frais Base": "",
      "Enlèvement": "",
      "Livraison": "",
      "Emballage": "",
      "Annexes/Assurance": "",
      "Com. Enlèvement Agence": summary.potential?.details_agence?.com_enlevement || 0,
      "Com. Emballage Agence": summary.potential?.details_agence?.com_emballage || 0,
      "Com. Livraison Agence": summary.potential?.details_agence?.com_livraison || 0,
      "Com. Retard Agence": summary.potential?.details_agence?.com_retard || 0,
      "Statut Paiement": "",
      "Date": ""
    };

    dataToExport.push(summaryRow);

    // Create Worksheet
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    
    // Create Workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Comptabilité");

    // Save File
    const fileName = `Export_Compta_${dateDebut}_au_${dateFin}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  const handleExportPDF = async () => {
    setIsExportDropdownOpen(false);
    if (!filteredData || filteredData.length === 0) return;

    // Totaux recalculés sur l'onglet actif (International ou Interville),
    // comme les cartes de la page - summary.potential mélange les deux.
    const s = scopedSummary.potential;
    const d = s.details_agence;
    const devise = getCurrencyLabel();
    const isInterville = accountingScope === 'interville';
    const encaisse = s.total_cash_received;
    const nbPayes = filteredData.filter((i) => i.statut_paiement === 'paye').length;
    const nbAutres = filteredData.length - nbPayes;
    const dateOf = (i) => new Date(i.created_at);
    const rows = [...filteredData].sort((a, b) => dateOf(a) - dateOf(b));

    const ctx = await startReport({
      title: 'Rapport comptable',
      subtitle: `${isInterville ? 'Interville' : 'International'} · ${formatDate(dateDebut)} - ${formatDate(dateFin)}`,
      brand: agencyData?.nom || 'Tour Shop',
      logo: agencyData?.logo || null,
      orientation: 'landscape',
      meta: [
        { label: 'Période', value: `${formatDate(dateDebut)} - ${formatDate(dateFin)}` },
        ...(agencyData?.pays ? [{ label: 'Pays', value: agencyData.pays }] : []),
        { label: 'Expéditions', value: String(rows.length) },
      ],
    });

    drawKpis(ctx, [
      { label: 'Part agence', value: formatPDFNumber(s.total_agence), devise, highlight: true, sub: `${formatPDFPercent(s.total_agence, s.total_client_due)} du total client` },
      { label: 'Total client (dû)', value: formatPDFNumber(s.total_client_due), devise, sub: `${rows.length} expédition${rows.length > 1 ? 's' : ''}` },
      { label: 'Part backoffice', value: formatPDFNumber(s.total_backoffice), devise, color: PDF_COLORS.backoffice, sub: `${formatPDFPercent(s.total_backoffice, s.total_client_due)} du total` },
      { label: 'Part livreurs', value: formatPDFNumber(s.total_livreur), devise, color: PDF_COLORS.livreurs, sub: `${formatPDFPercent(s.total_livreur, s.total_client_due)} du total` },
      { label: 'Encaissé', value: formatPDFNumber(encaisse), devise, color: PDF_COLORS.entree, sub: `${nbPayes} payée${nbPayes > 1 ? 's' : ''} · ${nbAutres} en attente` },
    ]);

    drawSectionTitle(ctx, 'Répartition du total client');
    drawBreakdown(ctx, {
      total: s.total_client_due,
      devise,
      segments: [
        { label: 'Agence', value: s.total_agence, color: PDF_COLORS.agence },
        { label: 'Backoffice', value: s.total_backoffice, color: PDF_COLORS.backoffice },
        { label: 'Livreurs', value: s.total_livreur, color: PDF_COLORS.livreurs },
      ],
    });

    drawSectionTitle(ctx, 'Détail des commissions agence');
    drawFigures(ctx, [
      ...(isInterville
        ? [
            { label: 'Trajet (départ)', value: `${formatPDFNumber(d.trajet_depart)} ${devise}` },
            { label: 'Trajet (arrivée)', value: `${formatPDFNumber(d.trajet_arrivee)} ${devise}` },
          ]
        : [
            { label: 'Marge prestation', value: `${formatPDFNumber(d.marge_prestation)} ${devise}` },
            { label: 'Com. retard', value: `${formatPDFNumber(d.com_retard)} ${devise}` },
          ]),
      { label: 'Com. enlèvement', value: `${formatPDFNumber(d.com_enlevement)} ${devise}` },
      { label: 'Com. emballage', value: `${formatPDFNumber(d.com_emballage)} ${devise}` },
      { label: 'Com. livraison', value: `${formatPDFNumber(d.com_livraison)} ${devise}` },
      ...(d.retenue_parrainage > 0 ? [{ label: 'Retenue parrainage', value: `- ${formatPDFNumber(d.retenue_parrainage)} ${devise}`, color: PDF_COLORS.sortie }] : []),
    ]);

    const parts = (i) => {
      const a = i.accounting_details || {};
      const n = (k) => parseFloat(a[k] || 0);
      return {
        total: n('total_client_due'),
        agence: n('agence_depart') + n('agence_arrivee'),
        backoffice: n('backoffice_depart') + n('backoffice_arrivee'),
        livreurs: n('livreur_depart') + n('livreur_arrivee'),
      };
    };
    const right = { halign: 'right' };

    drawTable(ctx, {
      head: [[
        'Date', 'Référence', 'Expéditeur', 'Type', 'Trajet',
        { content: `Total client (${devise})`, styles: right },
        { content: 'Agence', styles: right },
        { content: 'Backoffice', styles: right },
        { content: 'Livreurs', styles: right },
        { content: 'Paiement', styles: { halign: 'center' } },
      ]],
      body: rows.map((i) => {
        const p = parts(i);
        return [
          formatDate(i.created_at),
          i.reference || '—',
          i.expediteur?.nom_prenom || '—',
          getTypeLabel(i.type_expedition),
          `${i.code_pays_depart || '?'} > ${i.code_pays_destination || '?'}`,
          formatPDFNumber(p.total),
          formatPDFNumber(p.agence),
          formatPDFNumber(p.backoffice),
          formatPDFNumber(p.livreurs),
          getStatusLabel(i.statut_paiement),
        ];
      }),
      foot: [[
        { content: `TOTAL · ${rows.length} expédition${rows.length > 1 ? 's' : ''}`, colSpan: 5 },
        { content: formatPDFNumber(s.total_client_due), styles: right },
        { content: formatPDFNumber(s.total_agence), styles: right },
        { content: formatPDFNumber(s.total_backoffice), styles: right },
        { content: formatPDFNumber(s.total_livreur), styles: right },
        { content: `${nbPayes} / ${rows.length} payées`, styles: { halign: 'center' } },
      ]],
      columnStyles: {
        0: { cellWidth: 19 },
        1: { cellWidth: 32, fontStyle: 'bold' },
        2: { cellWidth: 'auto' },
        3: { cellWidth: 24 },
        4: { cellWidth: 15, halign: 'center' },
        5: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 23, halign: 'right', fontStyle: 'bold', textColor: PDF_COLORS.agence },
        7: { cellWidth: 23, halign: 'right', textColor: PDF_COLORS.backoffice },
        8: { cellWidth: 21, halign: 'right', textColor: PDF_COLORS.livreurs },
        9: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 9) {
          data.cell.styles.textColor = data.cell.raw === 'Payé' ? PDF_COLORS.entree : PDF_COLORS.attente;
        }
      },
    });

    finishReport(ctx, `Rapport_comptable_${isInterville ? 'Interville' : 'International'}_${dateDebut}_au_${dateFin}`);
  };

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6 animate-fade-in">
      
      {/* Page Header - Scope (International/Interville) sur la ligne du
          titre, à droite, comme l'action principale de TransactionsPro.jsx. */}
      <PageHeader
          title="Comptabilité & Flux"
          subtitle="Tableau de bord financier professionnel - Analyse des revenus et répartition des commissions"
          actions={
            <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1 w-fit">
              {[
                { id: 'international', label: 'International' },
                { id: 'interville', label: 'Interville' }
              ].map(scope => (
                <button
                  key={scope.id}
                  onClick={() => setAccountingScope(scope.id)}
                  className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-all ${
                    accountingScope === scope.id
                      ? 'bg-[#005566] text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
            </div>
          }
        />

      {/* Dates à gauche, actions secondaires (export/actualiser) à droite -
          même design que TransactionsPro.jsx. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 sm:px-3 py-1.5">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">Du</span>
            <input
              type="date"
              className="text-[11px] sm:text-xs font-medium text-slate-700 bg-transparent border-none focus:ring-0 p-0 cursor-pointer w-full"
              value={dateDebut}
              onChange={(e) => setDateDebut(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 sm:px-3 py-1.5">
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">au</span>
            <input
              type="date"
              className="text-[11px] sm:text-xs font-medium text-slate-700 bg-transparent border-none focus:ring-0 p-0 cursor-pointer w-full"
              value={dateFin}
              onChange={(e) => setDateFin(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
              className={`h-8 sm:h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 border rounded-lg text-xs font-semibold transition-all shadow-sm active:scale-95 ${
                isExportDropdownOpen
                ? 'bg-slate-100 border-slate-300 text-slate-900'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              disabled={!filteredData || filteredData.length === 0}
            >
              <span className="hidden sm:inline">Exporter</span>
              <ChevronDownIcon className={`w-3 h-3 ml-1 transition-transform ${isExportDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isExportDropdownOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-lg shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="p-1">
                  <button
                    onClick={handleExportExcel}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <div className="w-7 h-7 flex items-center justify-center bg-emerald-50 text-emerald-600 rounded-lg">
                      <TableCellsIcon className="w-4 h-4" />
                    </div>
                    <span>Format Excel (.xlsx)</span>
                  </button>
                  <button
                    onClick={handleExportPDF}
                    className="w-full flex items-center gap-3 px-3 py-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    <div className="w-7 h-7 flex items-center justify-center bg-red-50 text-red-600 rounded-lg">
                      <DocumentArrowDownIcon className="w-4 h-4" />
                    </div>
                    <span>Rapport PDF (.pdf)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => loadAccounting({ date_debut: dateDebut, date_fin: dateFin }, true)}
            disabled={status === 'loading'}
            className="h-8 sm:h-9 px-3 sm:px-4 flex items-center gap-1.5 sm:gap-2 bg-white border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 transition-all disabled:opacity-50 text-xs font-medium"
          >
            <ArrowPathIcon className={`w-4 h-4 ${status === 'loading' ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Actualiser</span>
          </button>
        </div>
      </div>

      {/* KPI Section - Responsive Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Potentiel Stats */}
        {[
          { label: "Montant Global", value: scopedSummary.potential.total_client_due, sub: "Montant total facturé", color: "text-slate-900", bg: "bg-slate-50", icon: ShoppingBagIcon },
          { label: "Commission Agence (Total)", value: scopedSummary.potential.total_agence, sub: "Déjà perçu + Attendue", color: "text-blue-600", bg: "bg-blue-50/50", icon: BuildingOfficeIcon, isMain: true },
          { label: "Part Backoffice / HUB", value: scopedSummary.potential.total_backoffice, sub: "Frais de service système", color: "text-slate-600", bg: "bg-slate-50", icon: BanknotesIcon }
        ].map((kpi, idx) => (
          <div key={idx} className={`p-3 sm:p-4 rounded-lg border border-slate-200 bg-white shadow-sm relative overflow-hidden`}>
            {kpi.indicator && <div className={`absolute top-0 left-0 w-1 h-full ${kpi.indicator}`} />}
            <div className="flex justify-between items-start mb-1.5 sm:mb-2">
              <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-tight">{kpi.label}</p>
              <kpi.icon className={`w-3.5 sm:w-4 h-3.5 sm:h-4 ${kpi.color} opacity-40`} />
            </div>
            <div className="flex items-baseline gap-1">
              <span className={`text-base sm:text-xl font-bold tabular-nums ${kpi.color}`}>
                {formatCurrency(kpi.value)}
              </span>
              <span className="text-[9px] sm:text-[10px] font-semibold text-slate-400">{getCurrencyLabel()}</span>
            </div>
            <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 sm:mt-1.5 font-medium line-clamp-1">{kpi.sub}</p>
          </div>
        ))}

        {/* Réel Encaissé : dernière carte, avec répartition Agence/Backoffice
            dans le montant réellement perçu (pas le potentiel) - proportion
            calculée sur les parts potentielles, appliquée au réel encaissé. */}
        {(() => {
          const totalPotentiel = (scopedSummary.potential.total_agence || 0) + (scopedSummary.potential.total_backoffice || 0);
          const reelEncaisse = scopedSummary.real.total_cash_received || 0;
          const partAgenceRatio = totalPotentiel > 0 ? (scopedSummary.potential.total_agence || 0) / totalPotentiel : 0;
          const reelAgence = reelEncaisse * partAgenceRatio;
          const reelBackoffice = reelEncaisse - reelAgence;
          return (
            <div className="p-3 sm:p-4 rounded-lg border border-slate-200 bg-white shadow-sm relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
              <div className="flex justify-between items-start mb-1.5 sm:mb-2">
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Réel Encaissé en Agence</p>
                <CheckCircleIcon className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-emerald-600 opacity-40" />
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-base sm:text-xl font-bold tabular-nums text-emerald-600">
                  {formatCurrency(reelEncaisse)}
                </span>
                <span className="text-[9px] sm:text-[10px] font-semibold text-slate-400">{getCurrencyLabel()}</span>
              </div>
              {reelEncaisse > 0 ? (
                <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 sm:mt-1.5 font-medium">
                  Agence {formatCurrency(reelAgence)} · HUB {formatCurrency(reelBackoffice)}
                </p>
              ) : (
                <p className="text-[9px] sm:text-[10px] text-slate-400 mt-1 sm:mt-1.5 font-medium line-clamp-1">Physiquement perçu</p>
              )}
            </div>
          );
        })()}
      </div>

      {/* Règlements avec le backoffice : ce que l'agence doit reverser et
          ce qu'elle doit recevoir, distinct des KPI ci-dessus qui montrent
          la répartition théorique des commissions. */}
      <FluxFinanciersSection
        agenceId={agencyData?.id}
        formatCurrency={formatCurrency}
      />

      {/* Détail des Commissions Agence - Responsive, même pattern que les
          cartes KPI (barre d'accent + icône + label/valeur sur fond blanc
          uni) plutôt qu'un cadre dégradé englobant, pour rester cohérent
          avec le reste de l'app. */}
      {(
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ReceiptPercentIcon className="w-4 h-4 text-slate-400" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-tight">Détail des Commissions Agence</h2>
            <span className="ml-auto text-[10px] sm:text-xs text-slate-500 font-medium">Période sélectionnée</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(accountingScope === 'interville' ? [
              { label: "Trajet Départ", value: scopedSummary.potential.details_agence.trajet_depart, icon: TruckIcon },
              { label: "Trajet Arrivée", value: scopedSummary.potential.details_agence.trajet_arrivee, icon: MapPinIcon },
              { label: "Enlèvement", value: scopedSummary.potential.details_agence.com_enlevement, icon: TruckIcon },
              { label: "Livraison", value: scopedSummary.potential.details_agence.com_livraison, icon: MapPinIcon },
              { label: "Parrainage (Retenue)", value: scopedSummary.potential.details_agence.retenue_parrainage, icon: InformationCircleIcon, negative: true },
            ] : [
              { label: "Marge Prestation", value: scopedSummary.potential.details_agence.marge_prestation, icon: ShoppingBagIcon },
              { label: "Enlèvement", value: scopedSummary.potential.details_agence.com_enlevement, icon: TruckIcon },
              { label: "Emballage", value: scopedSummary.potential.details_agence.com_emballage, icon: InboxIcon },
              { label: "Livraison", value: scopedSummary.potential.details_agence.com_livraison, icon: MapPinIcon },
              { label: "Retard", value: scopedSummary.potential.details_agence.com_retard, icon: InformationCircleIcon },
              { label: "Parrainage (Retenue)", value: scopedSummary.potential.details_agence.retenue_parrainage, icon: InformationCircleIcon, negative: true },
            ]).map((item, idx) => (
              <div key={idx} className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-lg pl-3 pr-3 py-3 min-w-0">
                <span className={`self-stretch w-1 rounded-sm shrink-0 ${item.negative ? 'bg-rose-600' : 'bg-blue-600'}`} aria-hidden="true" />
                <item.icon className={`w-7 h-7 shrink-0 ${item.negative ? 'text-rose-600' : 'text-blue-600'}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide leading-snug truncate">{item.label}</p>
                  <div className="flex items-baseline gap-1">
                    <span className={`text-base font-bold tabular-nums leading-tight ${item.negative ? 'text-rose-600' : 'text-blue-600'}`}>
                      {item.negative && item.value > 0 ? '-' : ''}{formatCurrency(item.value)}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">{getCurrencyLabel()}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GRAPHIQUE ÉVOLUTION DU CA */}
      <div className="hidden bg-white border border-slate-200 rounded-lg p-4 sm:p-5 shadow-sm animate-in fade-in duration-500">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <ArrowTrendingUpIcon className="w-5 h-5 text-blue-600" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-tight">Évolution du Chiffre d'Affaires</h2>
          </div>
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
            {['jour', 'semaine', 'mois', 'annee'].map(range => (
              <button
                key={range}
                onClick={() => setDateRange(range)}
                className={`px-2 sm:px-3 py-1 rounded text-[10px] font-semibold transition-all ${
                  dateRange === range
                    ? 'bg-[#005566] text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {range.charAt(0).toUpperCase() + range.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={revenueEvolution}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="periode" tick={{ fontSize: 11, fill: '#64748b' }} stroke="#cbd5e1" />
            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} stroke="#cbd5e1" />
            <Tooltip 
              contentStyle={{ 
                backgroundColor: '#fff', 
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                fontSize: '12px',
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'
              }}
              formatter={(value, name) => {
                if (name === 'CA') return [formatCurrency(value) + ' ' + getCurrencyLabel(), 'Chiffre d\'Affaires'];
                if (name === 'Commission') return [formatCurrency(value) + ' ' + getCurrencyLabel(), 'Commission Agence'];
                return [value, name];
              }}
              labelFormatter={(label) => {
                const item = revenueEvolution.find(d => d.periode === label);
                return `${label}${item ? ` (${item.count} exp.)` : ''}`;
              }}
            />
            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
            <Line type="monotone" dataKey="ca" stroke="#3b82f6" strokeWidth={3} name="CA" dot={{ fill: '#3b82f6', r: 4 }} activeDot={{ r: 6 }} />
            <Line type="monotone" dataKey="commission" stroke="#10b981" strokeWidth={3} name="Commission" dot={{ fill: '#10b981', r: 4 }} activeDot={{ r: 6 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Combined Table Area */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">

        {/* Table Toolbar - Responsive */}
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-50/50 border-b border-slate-100 flex items-center gap-3">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-3.5 sm:h-4 text-slate-400" />
            <input
              type="text"
              className="w-full pl-8 sm:pl-9 pr-2.5 sm:pr-3 py-1.5 bg-white border-2 border-slate-400 rounded-lg text-xs sm:text-sm placeholder:text-slate-400 focus:outline-none focus:border-slate-300 transition-all font-medium"
              placeholder="Référence, expéditeur, destinataire..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex items-center p-0.5 bg-white border border-slate-200 rounded-lg shadow-xs flex-shrink-0">
            {['', 'paye', 'en_attente'].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 sm:px-3 py-1 rounded-[4px] text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-all ${
                  statusFilter === s
                  ? 'bg-[#005566] text-white border border-[#005566]'
                  : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {s === '' ? 'Tous' : getStatusLabel(s)}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile Card View */}
        <div className="lg:hidden divide-y divide-slate-100">
          {status === 'loading' && filteredData.length === 0 ? (
            Array(3).fill(0).map((_, i) => (
              <div key={i} className="p-3 animate-pulse space-y-2">
                <div className="h-4 bg-slate-100 rounded w-1/3"></div>
                <div className="h-3 bg-slate-100 rounded w-full"></div>
                <div className="h-3 bg-slate-100 rounded w-2/3"></div>
              </div>
            ))
          ) : filteredData.length > 0 ? (
            filteredData.map((item) => (
              <div
                key={item.id}
                onClick={() => handleRowClick(item)}
                className="p-3 hover:bg-slate-50/80 transition-colors cursor-pointer active:scale-[0.99]"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-xs font-semibold text-slate-900 truncate">{item.reference}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[8px] font-bold uppercase ${getStatusStyle(item.statut_paiement)}`}>
                        {getStatusLabel(item.statut_paiement)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`px-1.5 py-0.5 rounded border text-[8px] font-bold ${getTypeStyle(item.type_expedition)}`}>
                        {getTypeLabel(item.type_expedition)}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 font-medium truncate">{item.expediteur?.nom_prenom || "Client Standard"}</p>
                  </div>
                  <ChevronRightIcon className="w-4 h-4 text-slate-300 flex-shrink-0" />
                </div>

                {/* Body - 3 Columns */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <p className="text-[9px] font-semibold text-slate-400 uppercase mb-0.5">CA Client</p>
                    <p className="text-xs font-semibold text-slate-700 tabular-nums">
                      <ConvertedAmount amount={item.accounting_details?.total_client_due} sourceCurrency={item.devise_origine} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] font-semibold text-slate-400 uppercase mb-0.5">Agence</p>
                    <p className="text-xs font-bold text-blue-600 tabular-nums">
                      <ConvertedAmount amount={(parseFloat(item.accounting_details?.agence_depart || 0) + parseFloat(item.accounting_details?.agence_arrivee || 0))} sourceCurrency={item.devise_origine} />
                    </p>
                  </div>
                  <div>
                    <p className="text-[9px] font-semibold text-slate-400 uppercase mb-0.5">HUB</p>
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      <ConvertedAmount amount={(parseFloat(item.accounting_details?.backoffice_depart || 0) + parseFloat(item.accounting_details?.backoffice_arrivee || 0))} sourceCurrency={item.devise_origine} />
                    </p>
                  </div>
                </div>

                {/* Footer */}
                <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[10px] font-medium text-slate-500">{formatDate(item.created_at)}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="p-8 text-center">
              <div className="opacity-40 flex flex-col items-center gap-2">
                <InboxIcon className="w-8 h-8 text-slate-300" />
                <p className="text-xs font-semibold">Aucun flux financier</p>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/30 border-b border-slate-100">
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Référence</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-right">CA Client</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-right">Part Agence</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-right">HUB / Syst.</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-center">Paiement</th>
                <th className="px-5 py-3 text-[11px] font-semibold text-slate-500 uppercase tracking-wider text-right">Date</th>
                <th className="px-2 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {status === 'loading' && filteredData.length === 0 ? (
                Array(5).fill(0).map((_, i) => (
                  <tr key={i}><td colSpan="8" className="px-5 py-5 animate-pulse"><div className="h-4 bg-slate-50 rounded" /></td></tr>
                ))
              ) : filteredData.length > 0 ? (
                filteredData.map((item) => (
                  <tr 
                    key={item.id} 
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    onClick={() => handleRowClick(item)}
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-slate-900">{item.reference}</span>
                        <span className="text-[11px] text-slate-400 font-medium">{item.expediteur?.nom_prenom || "Client Standard"}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${getTypeStyle(item.type_expedition)}`}>
                        {getTypeLabel(item.type_expedition)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-700 tabular-nums text-sm">
                      <ConvertedAmount amount={item.accounting_details?.total_client_due} sourceCurrency={item.devise_origine} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-blue-600 tabular-nums text-sm">
                      <ConvertedAmount amount={(parseFloat(item.accounting_details?.agence_depart || 0) + parseFloat(item.accounting_details?.agence_arrivee || 0))} sourceCurrency={item.devise_origine} />
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium text-slate-500 tabular-nums text-sm">
                      <ConvertedAmount amount={(parseFloat(item.accounting_details?.backoffice_depart || 0) + parseFloat(item.accounting_details?.backoffice_arrivee || 0))} sourceCurrency={item.devise_origine} />
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${getStatusStyle(item.statut_paiement)}`}>
                        {getStatusLabel(item.statut_paiement)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs font-medium text-slate-500">
                      {formatDate(item.created_at)}
                    </td>
                    <td className="px-2 py-3.5 text-right">
                      <ChevronRightIcon className="w-4 h-4 text-slate-300 group-hover:text-slate-900 transition-colors" />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="px-5 py-20 text-center">
                    <div className="opacity-40 flex flex-col items-center gap-2">
                       <InboxIcon className="w-8 h-8 text-slate-300" />
                       <p className="text-xs font-semibold">Aucun flux financier sur cette période</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Solde Emballage */}
      {accountingScope === 'international' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
          <button
            onClick={() => setEmballageExpanded(e => !e)}
            className="w-full flex items-center justify-between px-4 py-3 bg-slate-50/50 border-b border-slate-100 hover:bg-slate-50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <InboxIcon className="w-4 h-4 text-amber-500" />
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-tight">Solde Emballage</h2>
              {emballageByDay.length > 0 && (
                <span className="bg-amber-100 text-amber-700 border border-amber-200 text-[10px] font-bold px-1.5 py-0.5 rounded">
                  {emballageByDay.reduce((s, d) => s + d.items.length, 0)} vente{emballageByDay.reduce((s, d) => s + d.items.length, 0) > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right hidden sm:block">
                <p className="text-[10px] text-slate-400 font-medium">Total emballages vendus</p>
                <p className="text-sm font-bold text-amber-600 tabular-nums">{formatCurrency(totalEmballage)} <span className="text-[10px] font-semibold text-slate-400">{getCurrencyLabel()}</span></p>
              </div>
              <div className="text-right hidden sm:block">
                <p className="text-[10px] text-slate-400 font-medium">Commission agence</p>
                <p className="text-sm font-bold text-blue-600 tabular-nums">{formatCurrency(totalCommEmballageAgence)} <span className="text-[10px] font-semibold text-slate-400">{getCurrencyLabel()}</span></p>
              </div>
              <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${emballageExpanded ? 'rotate-180' : ''}`} />
            </div>
          </button>

          {emballageExpanded && (
            emballageByDay.length === 0 ? (
              <div className="p-8 text-center">
                <div className="opacity-40 flex flex-col items-center gap-2">
                  <InboxIcon className="w-8 h-8 text-slate-300" />
                  <p className="text-xs font-semibold">Aucune vente d'emballage sur cette période</p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {emballageByDay.map(day => (
                  <div key={day.jour} className="px-4 py-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                        <span className="text-xs font-bold text-slate-700">{day.jour}</span>
                        <span className="text-[10px] text-slate-400 font-medium">{day.items.length} vente{day.items.length > 1 ? 's' : ''}</span>
                      </div>
                      <div className="flex items-center gap-4 text-right">
                        <div>
                          <p className="text-[9px] text-slate-400 font-semibold uppercase">Total jour</p>
                          <p className="text-xs font-bold text-amber-600 tabular-nums">{formatCurrency(day.total)} {getCurrencyLabel()}</p>
                        </div>
                        <div className="hidden sm:block">
                          <p className="text-[9px] text-slate-400 font-semibold uppercase">Com. agence</p>
                          <p className="text-xs font-bold text-blue-600 tabular-nums">{formatCurrency(day.totalCommAgence)} {getCurrencyLabel()}</p>
                        </div>
                      </div>
                    </div>
                    <div className="ml-5 space-y-1">
                      {day.items.map(item => (
                        <div
                          key={item.id}
                          onClick={() => handleRowClick(item)}
                          className="flex items-center justify-between py-1.5 px-2 rounded bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition-colors border border-amber-100/50"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[10px] font-semibold text-slate-600 truncate">{item.reference}</span>
                            <span className="text-[9px] text-slate-400 truncate hidden sm:inline">{item.expediteur?.nom_prenom}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[10px] font-bold text-amber-700 tabular-nums">{formatCurrency(item.frais_emballage)} {getCurrencyLabel()}</span>
                            {parseFloat(item.commission_details?.emballage?.agence || 0) > 0 && (
                              <span className="text-[10px] font-bold text-blue-600 tabular-nums hidden sm:inline">(agence: {formatCurrency(item.commission_details.emballage.agence)})</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="px-4 py-3 bg-slate-50/50 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-tight">Total période</span>
                  <div className="flex items-center gap-6">
                    <div className="text-right">
                      <p className="text-[9px] text-slate-400 font-semibold uppercase">Emballages</p>
                      <p className="text-sm font-bold text-amber-600 tabular-nums">{formatCurrency(totalEmballage)} {getCurrencyLabel()}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[9px] text-slate-400 font-semibold uppercase">Com. agence</p>
                      <p className="text-sm font-bold text-blue-600 tabular-nums">{formatCurrency(totalCommEmballageAgence)} {getCurrencyLabel()}</p>
                    </div>
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Professional Detail Modal */}
      {isModalOpen && selectedExpedition && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/10 backdrop-blur-[1px]">
          <div 
            className="w-full max-w-lg bg-white rounded-lg shadow-2xl overflow-hidden border border-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 uppercase">Détails comptables</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-900"><XMarkIcon className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-6">
              
              <div className="flex justify-between items-end border-b border-slate-100 pb-5">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Total Client</p>
                  <p className="text-2xl font-bold text-slate-900 tracking-tight">
                    <ConvertedAmount amount={selectedExpedition.accounting_details?.total_client_due} sourceCurrency={selectedExpedition.devise_origine} />
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase border ${getStatusStyle(selectedExpedition.statut_paiement)}`}>
                  {getStatusLabel(selectedExpedition.statut_paiement)}
                </span>
              </div>

              {/* Répartition Détaillée des Gains de l'Agence */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-bold text-slate-900 uppercase flex items-center gap-1.5 opacity-50">
                    <ReceiptPercentIcon className="w-3.5 h-3.5" /> Répartition Détaillée des Gains
                  </h4>
                  <p className="text-xs font-bold text-blue-600">
                    Total Agence: {formatCurrency((parseFloat(selectedExpedition.accounting_details?.agence_depart || 0) + parseFloat(selectedExpedition.accounting_details?.agence_arrivee || 0)))} {getCurrencyLabel(selectedExpedition.devise_origine)}
                  </p>
                </div>

                {/* Agence de Départ (Tour Shop) */}
                {parseFloat(selectedExpedition.accounting_details?.agence_depart || 0) > 0 && (
                  <div className="bg-blue-50/50 rounded-lg p-4 border border-blue-100">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[11px] font-bold text-blue-900 uppercase">Agence de Départ (Tour Shop)</p>
                      <p className="text-lg font-bold text-blue-600 tabular-nums">{formatCurrency(selectedExpedition.accounting_details?.agence_depart)} {getCurrencyLabel(selectedExpedition.devise_origine)}</p>
                    </div>
                    <div className="space-y-2 pl-3 border-l-2 border-blue-200">
                      {selectedExpedition.type_expedition === 'interville'
                        ? (parseFloat(selectedExpedition.commission_details?.trajet_interville?.agence_depart || 0) > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-600">Trajet Interville (Part)</span>
                            <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.commission_details.trajet_interville.agence_depart)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                          </div>
                        ))
                        : (parseFloat(selectedExpedition.montant_prestation || 0) > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-600">Montant Expédition (Com.)</span>
                            <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.montant_prestation)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                          </div>
                        ))}
                      {selectedExpedition.commission_details?.enlevement && parseFloat(selectedExpedition.commission_details.enlevement.agence || 0) > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600">Frais d'Enlèvement (Part)</span>
                          <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.commission_details.enlevement.agence)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                        </div>
                      )}
                      {selectedExpedition.commission_details?.emballage && parseFloat(selectedExpedition.commission_details.emballage.agence || 0) > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600">Frais d'Emballage (Part)</span>
                          <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.commission_details.emballage.agence)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                        </div>
                      )}
                      {parseFloat(selectedExpedition.commission_details?.parrainage?.montant || 0) > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-rose-600">Parrainage (Retenue)</span>
                          <span className="text-rose-600 font-semibold tabular-nums">-{formatCurrency(selectedExpedition.commission_details.parrainage.montant)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Agence d'Arrivée */}
                {parseFloat(selectedExpedition.accounting_details?.agence_arrivee || 0) > 0 && (
                  <div className="bg-blue-50/50 rounded-lg p-4 border border-blue-100">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[11px] font-bold text-blue-900 uppercase">Agence d'Arrivée</p>
                      <p className="text-lg font-bold text-blue-600 tabular-nums">{formatCurrency(selectedExpedition.accounting_details?.agence_arrivee)} {getCurrencyLabel(selectedExpedition.devise_origine)}</p>
                    </div>
                    <div className="space-y-2 pl-3 border-l-2 border-blue-200">
                      {parseFloat(selectedExpedition.commission_details?.trajet_interville?.agence_arrivee || 0) > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600">Trajet Interville (Part)</span>
                          <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.commission_details.trajet_interville.agence_arrivee)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                        </div>
                      )}
                      {selectedExpedition.commission_details?.livraison && parseFloat(selectedExpedition.commission_details.livraison.agence || 0) > 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600">Frais de Livraison (Part)</span>
                          <span className="text-slate-800 font-semibold tabular-nums">{formatCurrency(selectedExpedition.commission_details.livraison.agence)} {getCurrencyLabel(selectedExpedition.devise_origine)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Récapitulatif des autres acteurs (info seulement) */}
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-3">Autres Acteurs (Info)</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                      <p className="text-[9px] font-bold text-slate-500 uppercase mb-1">Backoffice</p>
                      <p className="text-sm font-bold text-slate-700 tabular-nums">
                        {formatCurrency((parseFloat(selectedExpedition.accounting_details?.backoffice_depart || 0) + parseFloat(selectedExpedition.accounting_details?.backoffice_arrivee || 0)))} {getCurrencyLabel(selectedExpedition.devise_origine)}
                      </p>
                    </div>
                    {(parseFloat(selectedExpedition.accounting_details?.livreur_depart || 0) > 0 || parseFloat(selectedExpedition.accounting_details?.livreur_arrivee || 0) > 0) && (
                      <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                        <p className="text-[9px] font-bold text-slate-500 uppercase mb-1">Livreurs</p>
                        <p className="text-sm font-bold text-slate-700 tabular-nums">
                          {formatCurrency((parseFloat(selectedExpedition.accounting_details?.livreur_depart || 0) + parseFloat(selectedExpedition.accounting_details?.livreur_arrivee || 0)))} {getCurrencyLabel(selectedExpedition.devise_origine)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-50 flex flex-col gap-2">
                 <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase">
                   <UserIcon className="w-3 h-3" /> Expéditeur: <span className="text-slate-700 ml-1">{selectedExpedition.expediteur?.nom_prenom}</span>
                 </div>
                 <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase">
                   <MapPinIcon className="w-3 h-3" /> Destination: <span className="text-slate-700 ml-1">{getCountryName(selectedExpedition.code_pays_destination) || selectedExpedition.pays_destination}</span>
                 </div>
              </div>

            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button onClick={() => setIsModalOpen(false)} className="px-6 py-2 bg-slate-900 text-white rounded text-xs font-bold uppercase hover:bg-slate-800 transition-all">Fermer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Comptabilite;
