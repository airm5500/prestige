package rest.service.impl;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TemporalType;
import javax.persistence.Tuple;
import org.apache.commons.lang.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.json.JSONObject;
import rest.service.ListDesBonService;

import rest.service.dto.BonsDTO;
import rest.service.dto.BonsParam;
import rest.service.dto.BonsTotauxDTO;
import util.DateCommonUtils;
import util.DateConverter;
import util.FunctionUtils;

/**
 *
 * @author koben
 */
@Stateless
public class ListDesBonServiceImpl implements ListDesBonService {

    private static final Logger LOG = Logger.getLogger(ListDesBonServiceImpl.class.getName());
    private static final String EXCLUDE_STATEMENT = " AND  p.`lg_PREENREGISTREMENT_ID` NOT IN (SELECT v.preenregistrement_id FROM vente_exclu v) ";
    private static final String QUERY = "SELECT  DATE_FORMAT(p.`dt_UPDATED`, \"%d/%m/%Y\") AS dtUPDATED,DATE_FORMAT(p.`dt_UPDATED`, \"%H:%i:%s\") AS HEURE, tp.lg_TIERS_PAYANT_ID AS tiersPayantId, tp.str_NAME AS libelleTiersPayant,typeTp.str_LIBELLE_TYPE_TIERS_PAYANT AS typeTiersPayant, \n"
            + " COALESCE(grp.str_LIBELLE, '') AS groupeLibelle, \n"
            + " cp.int_PRICE AS cpAmount , p.`str_REF`, cp.`int_PERCENT`,cp.`int_PRICE_RESTE`, p.`int_PRICE_REMISE`\n"
            + "  ,cp.lg_PREENREGISTREMENT_ID AS lg_PREENREGISTREMENT_ID ,"
            + " CASE WHEN p.`lg_AYANTS_DROITS_ID` IS NOT NULL THEN COALESCE(ayd.`str_FIRST_NAME`, p.`str_FIRST_NAME_CUSTOMER`) ELSE COALESCE(clt.`str_FIRST_NAME`, p.`str_FIRST_NAME_CUSTOMER`) END AS str_FIRST_NAME_CUSTOMER,"
            + " CASE WHEN p.`lg_AYANTS_DROITS_ID` IS NOT NULL THEN COALESCE(ayd.`str_LAST_NAME`, p.`str_LAST_NAME_CUSTOMER`) ELSE COALESCE(clt.`str_LAST_NAME`, p.`str_LAST_NAME_CUSTOMER`) END AS str_LAST_NAME_CUSTOMER,"
            + " clt.`str_FIRST_NAME`,clt.`str_LAST_NAME`,cl.`str_NUMERO_SECURITE_SOCIAL`,cp.`str_REF_BON`,\n"
            /*
             * demande du 02/12 : facture qui porte deja le bon, comme l'onglet Pointage (retour du 30/11) : ni modele,
             * ni avoir, ni supprimee ; la plus recente ; « id|code » ; index idx_facture_detail_ref
             */
            + " (SELECT CONCAT(f.lg_FACTURE_ID, '|', f.str_CODE_FACTURE) FROM t_facture_detail fd"
            + "   JOIN t_facture f ON f.lg_FACTURE_ID = fd.lg_FACTURE_ID"
            + "   WHERE fd.str_REF = cp.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID AND COALESCE(f.template, 0) = 0"
            + "   AND LOWER(COALESCE(f.str_STATUT, '')) NOT IN ('avoir', 'delete')"
            + "   ORDER BY f.dt_DATE_FACTURE DESC, f.dt_CREATED DESC LIMIT 1) AS facture\n"
            + "FROM  t_preenregistrement_compte_client_tiers_payent cp,\n"
            + "t_compte_client_tiers_payant cl, t_tiers_payant tp LEFT JOIN t_groupe_tierspayant grp ON grp.lg_GROUPE_ID = tp.lg_GROUPE_ID,\n"
            + " t_compte_client cpt,t_type_tiers_payant typeTp, t_client clt, mvttransaction m,"
            + " t_preenregistrement p LEFT JOIN t_ayant_droit ayd ON ayd.`lg_AYANTS_DROITS_ID` = p.`lg_AYANTS_DROITS_ID`\n"
            + " WHERE cp.lg_COMPTE_CLIENT_TIERS_PAYANT_ID=cl.lg_COMPTE_CLIENT_TIERS_PAYANT_ID\n"
            + " AND cl.lg_TIERS_PAYANT_ID=tp.lg_TIERS_PAYANT_ID AND\n"
            + " cl.lg_COMPTE_CLIENT_ID=cpt.lg_COMPTE_CLIENT_ID \n"
            + "AND tp.lg_TYPE_TIERS_PAYANT_ID=typeTp.`lg_TYPE_TIERS_PAYANT_ID` AND cpt.`lg_CLIENT_ID`=clt.`lg_CLIENT_ID`\n"
            + "AND p.`lg_PREENREGISTREMENT_ID`=cp.`lg_PREENREGISTREMENT_ID` AND m.pkey=p.`lg_PREENREGISTREMENT_ID` AND p.`dt_UPDATED` >= :debut AND p.`dt_UPDATED` <= :fin  AND m.`typeTransaction`=1 AND m.pkey=p.`lg_PREENREGISTREMENT_ID` AND p.`str_STATUT`='is_Closed' AND p.`lg_TYPE_VENTE_ID` <> :depotExtension AND m.`lg_EMPLACEMENT_ID` =:emplacementId "
            + " AND p.imported=0 AND p.`b_IS_CANCEL`=0 AND p.`int_PRICE` >0 {excludeStatement} {search} {tierspayantId} {typeTp} {groupeTp} ORDER BY  libelleTiersPayant,p.`dt_UPDATED`  ";

    /*
     * Plan du 14/11, point 3 : la recherche et le tiers payant passent en parametres lies. Colles dans le SQL, le tiers
     * payant (sans guillemets) faisait echouer la requete pour un identifiant non numerique (liste vide) et etait
     * compare en nombre ; une apostrophe dans la recherche cassait la requete. Memes conditions qu'avant.
     */
    /*
     * Audit du 24/12 : parametres NOMMES pour ces deux filtres. Numerotes, la recherche sans tiers payant laissait un
     * trou dans la suite (?4 puis ?6) : la requete etait refusee et la liste toujours vide. Le nom du client est
     * cherche en entier (le prenom l'etait deux fois), ainsi que la reference de la vente et celle du ticket. Le nom
     * garde sur la vente (regle de l'ancienne page) et celui de l'ayant droit, affiche dans la ligne, sont trouves
     * aussi.
     */
    static final String RAPPORT_SQL_LIKE = " AND (cp.`str_REF_BON` LIKE :recherche OR cl.`str_NUMERO_SECURITE_SOCIAL` LIKE :recherche OR tp.str_NAME LIKE :recherche"
            + " OR clt.`str_FIRST_NAME` LIKE :recherche OR clt.`str_LAST_NAME` LIKE :recherche OR CONCAT(clt.`str_FIRST_NAME`, ' ', clt.`str_LAST_NAME`) LIKE :recherche"
            + " OR p.`str_FIRST_NAME_CUSTOMER` LIKE :recherche OR p.`str_LAST_NAME_CUSTOMER` LIKE :recherche OR CONCAT(p.`str_FIRST_NAME_CUSTOMER`, ' ', p.`str_LAST_NAME_CUSTOMER`) LIKE :recherche"
            + " OR ayd.`str_FIRST_NAME` LIKE :recherche OR ayd.`str_LAST_NAME` LIKE :recherche OR CONCAT(ayd.`str_FIRST_NAME`, ' ', ayd.`str_LAST_NAME`) LIKE :recherche"
            + " OR p.`str_REF` LIKE :recherche OR p.`str_REF_TICKET` LIKE :recherche) ";
    static final String TIERS_PAYANT_ID = " AND tp.`lg_TIERS_PAYANT_ID`= :tiersPayantId ";
    private static final String TYPE_TIERS_PAYANT_ID = " AND tp.`lg_TYPE_TIERS_PAYANT_ID`= '%s' ";
    private static final String GROUPE_TIERS_PAYANT_ID = " AND tp.`lg_GROUPE_ID`= %s ";

    private static final String QUERY_TOTAUX = "SELECT  COUNT(cp.`lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID`)  AS nbreBon, SUM(cp.`int_PRICE`) AS montant "
            + " FROM  t_preenregistrement_compte_client_tiers_payent cp,\n"
            + " t_compte_client_tiers_payant cl, t_tiers_payant tp LEFT JOIN t_groupe_tierspayant grp ON grp.lg_GROUPE_ID = tp.lg_GROUPE_ID,\n"
            + " t_compte_client cpt,t_type_tiers_payant typeTp, t_client clt, mvttransaction m,"
            + " t_preenregistrement p LEFT JOIN t_ayant_droit ayd ON ayd.`lg_AYANTS_DROITS_ID` = p.`lg_AYANTS_DROITS_ID`\n"
            + " WHERE cp.lg_COMPTE_CLIENT_TIERS_PAYANT_ID=cl.lg_COMPTE_CLIENT_TIERS_PAYANT_ID\n"
            + " AND cl.lg_TIERS_PAYANT_ID=tp.lg_TIERS_PAYANT_ID AND\n"
            + " cl.lg_COMPTE_CLIENT_ID=cpt.lg_COMPTE_CLIENT_ID \n"
            + "AND tp.lg_TYPE_TIERS_PAYANT_ID=typeTp.`lg_TYPE_TIERS_PAYANT_ID` AND cpt.`lg_CLIENT_ID`=clt.`lg_CLIENT_ID`\n"
            + "AND p.`lg_PREENREGISTREMENT_ID`=cp.`lg_PREENREGISTREMENT_ID` AND m.pkey=p.`lg_PREENREGISTREMENT_ID` AND p.`dt_UPDATED` >= :debut AND p.`dt_UPDATED` <= :fin  AND m.`typeTransaction`=1 AND m.pkey=p.`lg_PREENREGISTREMENT_ID` AND p.`str_STATUT`='is_Closed' AND p.`lg_TYPE_VENTE_ID` <> :depotExtension AND m.`lg_EMPLACEMENT_ID` =:emplacementId "
            + " AND p.imported=0 AND p.`b_IS_CANCEL`=0 AND p.`int_PRICE` >0 {excludeStatement} {search} {tierspayantId} {typeTp} {groupeTp} ";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Override
    public List<BonsDTO> listAllBons(BonsParam bonsParam) {
        return listBonsList(bonsParam).stream().map(this::build).collect(Collectors.toList());
    }

    @Override
    public JSONObject listBons(BonsParam bonsParam) {
        BonsTotauxDTO bonsTotaux = listBonsTotaux(bonsParam);
        return FunctionUtils.returnData(listAllBons(bonsParam), bonsTotaux.getNbreBon(), bonsTotaux);
    }

    @Override
    public BonsTotauxDTO listBonsTotaux(BonsParam bonsParam) {
        Pair<LocalDateTime, LocalDateTime> dateParams = buildDateParams(bonsParam);
        String sql = replacePlaceHolder(QUERY_TOTAUX, bonsParam);
        LOG.log(Level.INFO, "sql--- listAllBons {0}", sql);
        try {
            // TIMESTAMP (et non DATE) : les bornes gardent leurs heures. Avec DATE, la borne de fin
            // etait tronquee a minuit (les bons du dernier jour etaient exclus) et les champs
            // heure debut/fin de l'ecran etaient ignores.
            Query query = lierFiltres(em.createNativeQuery(sql, Tuple.class), bonsParam)
                    .setParameter("depotExtension", DateConverter.DEPOT_EXTENSION)
                    .setParameter("emplacementId", bonsParam.getEmplacementId())
                    .setParameter("debut", DateCommonUtils.convertLocalDateTimeToDate(dateParams.getLeft()),
                            TemporalType.TIMESTAMP)
                    .setParameter("fin", DateCommonUtils.convertLocalDateTimeToDate(dateParams.getRight()),
                            TemporalType.TIMESTAMP);

            return Optional.ofNullable((Tuple) query.getSingleResult()).map(this::buildBonsTotaux)
                    .orElse(BonsTotauxDTO.builder().build());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return BonsTotauxDTO.builder().build();
        }

    }

    private String replacePlaceHolder(String sql, BonsParam bonsParam) {
        String search = bonsParam.getSearch();
        String tiersPayantId = bonsParam.getTiersPayantId();
        if (bonsParam.isShowAllAmount()) {
            sql = sql.replace("{excludeStatement}", "");

        } else {
            sql = sql.replace("{excludeStatement}", EXCLUDE_STATEMENT);
        }
        if (StringUtils.isNotEmpty(search)) {
            sql = sql.replace("{search}", RAPPORT_SQL_LIKE);
        } else {
            sql = sql.replace("{search}", "");
        }
        if (StringUtils.isNotEmpty(tiersPayantId)) {
            sql = sql.replace("{tierspayantId}", TIERS_PAYANT_ID);
        } else {
            sql = sql.replace("{tierspayantId}", "");
        }
        // Filtres : type de tiers payant et groupe de tiers payant. Les valeurs ne sont
        // acceptees que numeriques (identifiants techniques) pour rester inoffensives dans le SQL.
        if (StringUtils.isNotEmpty(bonsParam.getTypeTiersPayantId())
                && StringUtils.isNumeric(bonsParam.getTypeTiersPayantId())) {
            sql = sql.replace("{typeTp}", String.format(TYPE_TIERS_PAYANT_ID, bonsParam.getTypeTiersPayantId()));
        } else {
            sql = sql.replace("{typeTp}", "");
        }
        if (StringUtils.isNotEmpty(bonsParam.getGroupeId()) && StringUtils.isNumeric(bonsParam.getGroupeId())) {
            sql = sql.replace("{groupeTp}", String.format(GROUPE_TIERS_PAYANT_ID, bonsParam.getGroupeId()));
        } else {
            sql = sql.replace("{groupeTp}", "");
        }
        return sql;
    }

    /** Valeurs des parametres lies poses par replacePlaceHolder (memes conditions de presence). */
    private static Query lierFiltres(Query query, BonsParam bonsParam) {
        if (StringUtils.isNotEmpty(bonsParam.getTiersPayantId())) {
            query.setParameter("tiersPayantId", bonsParam.getTiersPayantId());
        }
        if (StringUtils.isNotEmpty(bonsParam.getSearch())) {
            query.setParameter("recherche", bonsParam.getSearch() + "%");
        }
        return query;
    }

    private List<Tuple> listBonsList(BonsParam bonsParam) {
        Pair<LocalDateTime, LocalDateTime> dateParams = buildDateParams(bonsParam);
        String sql = replacePlaceHolder(QUERY, bonsParam);
        LOG.log(Level.INFO, "sql--- listAllBons {0}", sql);
        try {
            // TIMESTAMP : memes bornes exactes que la requete des totaux (heures respectees)
            Query query = lierFiltres(em.createNativeQuery(sql, Tuple.class), bonsParam)
                    .setParameter("depotExtension", DateConverter.DEPOT_EXTENSION)
                    .setParameter("emplacementId", bonsParam.getEmplacementId())
                    .setParameter("debut", DateCommonUtils.convertLocalDateTimeToDate(dateParams.getLeft()),
                            TemporalType.TIMESTAMP)
                    .setParameter("fin", DateCommonUtils.convertLocalDateTimeToDate(dateParams.getRight()),
                            TemporalType.TIMESTAMP);
            if (!bonsParam.isAll()) {
                query.setFirstResult(bonsParam.getStart());
                query.setMaxResults(bonsParam.getLimit());
            }
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private BonsDTO build(Tuple tuple) {
        return BonsDTO.builder().dtUPDATED(tuple.get("dtUPDATED", String.class)).heure(tuple.get("HEURE", String.class))
                .tiersPayantId(tuple.get("tiersPayantId", String.class))
                .clientFullName(
                        tuple.get("str_FIRST_NAME", String.class) + " " + tuple.get("str_LAST_NAME", String.class))
                .beneficiaireFullName(tuple.get("str_FIRST_NAME_CUSTOMER", String.class) + " "
                        + tuple.get("str_LAST_NAME_CUSTOMER", String.class))
                .strNUMEROSECURITESOCIAL(tuple.get("str_NUMERO_SECURITE_SOCIAL", String.class))
                .strREFBON(tuple.get("str_REF_BON", String.class)).strREF(tuple.get("str_REF", String.class))
                .tiersPayantLibelle(tuple.get("libelleTiersPayant", String.class))
                .intPERCENT(tuple.get("int_PERCENT", Integer.class)).intPRICE(tuple.get("cpAmount", Integer.class))
                .lg_PREENREGISTREMENT_ID(tuple.get("lg_PREENREGISTREMENT_ID", String.class))
                .typeTiersPayant(tuple.get("typeTiersPayant", String.class))
                .groupeLibelle(tuple.get("groupeLibelle", String.class))
                .facture(codeFacture(tuple.get("facture", String.class)))
                .factureId(idFacture(tuple.get("facture", String.class))).build();
    }

    /** « id|code » de la facture qui porte le bon : le code, sinon vide. */
    static String codeFacture(String idCode) {
        if (idCode == null || idCode.indexOf('|') < 0) {
            return "";
        }
        return idCode.substring(idCode.indexOf('|') + 1);
    }

    /** « id|code » de la facture qui porte le bon : l'identifiant, sinon vide. */
    static String idFacture(String idCode) {
        if (idCode == null || idCode.indexOf('|') < 0) {
            return "";
        }
        return idCode.substring(0, idCode.indexOf('|'));
    }

    private BonsTotauxDTO buildBonsTotaux(Tuple tuple) {
        return BonsTotauxDTO.builder().nbreBon(tuple.get("nbreBon", BigInteger.class).intValue())
                .montant(tuple.get("montant", BigDecimal.class)).build();
    }

    /*
     * Point 14 : les deux editions de la liste des bons - « liste simple » et « liste avec produits » - sont mises au
     * format demande.
     *
     * Polices : titre 9 gras, nom du tiers payant 11 gras precede d'une puce (18/12), en-tetes de colonnes 8 gras,
     * lignes 8 normal, textes secondaires (sous-titres, lignes de produits) 7 normal. La police demandee est Arial ;
     * elle n'est pas garantie sur un serveur Linux, et un PDF qui la reclame sans l'embarquer s'affiche de toute facon
     * avec sa substitution. Helvetica, police de base du PDF, a les memes chasses qu'Arial et rend un document
     * identique sur toutes les machines : c'est elle qui est declaree.
     *
     * Le montant attendu est une COLONNE, placee apres le taux et mise en gras, au lieu de la ligne pleine largeur
     * precedente. Les dates sont sans heure. Aucun quadrillage : les cellules n'ont pas de bordure, seules les bandes
     * de titre et de total restent grisees.
     */
    @Override
    public byte[] buildBonsPdf(BonsParam bonsParam, boolean avecProduits, boolean parGroupe, String entete,
            String periode, String imprimePar) {
        List<BonsDTO> bons = listAllBons(bonsParam);
        Map<String, List<String[]>> produitsParVente = avecProduits
                ? produitsParVente(bons.stream().map(BonsDTO::getLg_PREENREGISTREMENT_ID).collect(Collectors.toList()))
                : java.util.Collections.emptyMap();

        com.lowagie.text.Document document = new com.lowagie.text.Document(com.lowagie.text.PageSize.A4, 24, 24, 24,
                34);
        java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
        try {
            com.lowagie.text.pdf.PdfWriter.getInstance(document, baos).setPageEvent(
                    new rest.report.pdf.PageSurTotal(avecProduits ? "Liste des bons avec produits" : "Liste des bons"));
            document.open();

            com.lowagie.text.Font titre = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 9);
            com.lowagie.text.Font sousTitre = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA, 7);
            com.lowagie.text.Font groupeFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 9, java.awt.Color.WHITE);
            com.lowagie.text.Font tpTitreFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, TAILLE_TIERS_PAYANT);
            com.lowagie.text.Font tpFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);
            com.lowagie.text.Font headFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);
            com.lowagie.text.Font cellFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA, 8);
            com.lowagie.text.Font montantFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);
            com.lowagie.text.Font produitFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA, 7, java.awt.Color.DARK_GRAY);

            document.add(new com.lowagie.text.Paragraph(entete, titre));
            document.add(new com.lowagie.text.Paragraph(
                    (avecProduits ? "LISTE DES BONS AVEC PRODUITS" : "LISTE DES BONS") + " - " + periode, sousTitre));
            document.add(new com.lowagie.text.Paragraph("Imprimé par : " + imprimePar, sousTitre));
            document.add(com.lowagie.text.Chunk.NEWLINE);

            // Regroupement : groupe -> tiers payant -> bons (ordre alphabetique stable)
            Map<String, Map<String, List<BonsDTO>>> arbre = new java.util.TreeMap<>();
            for (BonsDTO bon : bons) {
                String groupe = parGroupe
                        ? (StringUtils.isNotEmpty(bon.getGroupeLibelle()) ? bon.getGroupeLibelle() : "SANS GROUPE")
                        : "";
                arbre.computeIfAbsent(groupe, k -> new java.util.TreeMap<>())
                        .computeIfAbsent(bon.getTiersPayantLibelle() == null ? "" : bon.getTiersPayantLibelle(),
                                k -> new ArrayList<>())
                        .add(bon);
            }

            long totalGeneral = 0;
            int nbreBonsGeneral = 0;
            for (Map.Entry<String, Map<String, List<BonsDTO>>> groupeEntry : arbre.entrySet()) {
                long totalGroupe = 0;
                int nbreBonsGroupe = 0;
                if (parGroupe) {
                    com.lowagie.text.pdf.PdfPTable bandeau = new com.lowagie.text.pdf.PdfPTable(1);
                    bandeau.setWidthPercentage(100);
                    com.lowagie.text.pdf.PdfPCell cell = new com.lowagie.text.pdf.PdfPCell(
                            new com.lowagie.text.Phrase("GROUPE : " + groupeEntry.getKey(), groupeFont));
                    cell.setBackgroundColor(new java.awt.Color(52, 73, 94));
                    cell.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
                    cell.setPadding(4f);
                    bandeau.addCell(cell);
                    bandeau.setSpacingBefore(6f);
                    document.add(bandeau);
                }
                for (Map.Entry<String, List<BonsDTO>> tpEntry : groupeEntry.getValue().entrySet()) {
                    // 18/12 : nom du tiers payant precede d'une puce et agrandi (11 gras), pour le reperer d'un coup
                    // d'oeil
                    com.lowagie.text.Paragraph titreTp = new com.lowagie.text.Paragraph(
                            PUCE_TIERS_PAYANT + tpEntry.getKey(), tpTitreFont);
                    titreTp.setSpacingBefore(6f);
                    document.add(titreTp);

                    com.lowagie.text.pdf.PdfPTable table = new com.lowagie.text.pdf.PdfPTable(COLONNES_BON.length);
                    table.setWidthPercentage(100);
                    table.setWidths(LARGEURS_BON);
                    table.setSpacingBefore(2f);
                    table.setHeaderRows(1);
                    for (int i = 0; i < COLONNES_BON.length; i++) {
                        com.lowagie.text.pdf.PdfPCell hc = new com.lowagie.text.pdf.PdfPCell(
                                new com.lowagie.text.Phrase(COLONNES_BON[i], headFont));
                        hc.setGrayFill(0.88f);
                        hc.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
                        hc.setPadding(2f);
                        // le taux et le montant se lisent a droite
                        if (i >= COLONNES_BON.length - 2) {
                            hc.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_RIGHT);
                        }
                        table.addCell(hc);
                    }
                    long totalTp = 0;
                    for (BonsDTO bon : tpEntry.getValue()) {
                        // date seule : l'heure n'apporte rien a un etat de bons
                        table.addCell(celluleBon(nz(bon.getDtUPDATED()), cellFont, false));
                        table.addCell(celluleBon(nz(bon.getStrREF()), cellFont, false));
                        table.addCell(celluleBon(nz(bon.getStrREFBON()), cellFont, false));
                        table.addCell(celluleBon(nz(bon.getClientFullName()), cellFont, false));
                        table.addCell(celluleBon(nz(bon.getBeneficiaireFullName()), cellFont, false));
                        table.addCell(celluleBon(nz(bon.getStrNUMEROSECURITESOCIAL()), cellFont, false));
                        table.addCell(celluleBon(String.valueOf(bon.getIntPERCENT()), cellFont, true));
                        // montant attendu : colonne a part, en gras, juste apres le taux
                        table.addCell(celluleBon(formatMontant(bon.getIntPRICE()), montantFont, true));
                        totalTp += bon.getIntPRICE();
                        if (avecProduits) {
                            List<String[]> produits = produitsParVente.getOrDefault(bon.getLg_PREENREGISTREMENT_ID(),
                                    java.util.Collections.emptyList());
                            for (String[] p : produits) {
                                table.addCell(celluleBon("", produitFont, false));
                                com.lowagie.text.pdf.PdfPCell lib = celluleBon(p[0] + "  " + p[1], produitFont, false);
                                lib.setColspan(COLONNES_BON.length - 3);
                                table.addCell(lib);
                                table.addCell(celluleBon("x " + p[2], produitFont, true));
                                table.addCell(celluleBon(formatMontant(Integer.parseInt(p[3])), produitFont, true));
                            }
                        }
                    }
                    // total du tiers payant
                    com.lowagie.text.pdf.PdfPCell tot = new com.lowagie.text.pdf.PdfPCell(
                            new com.lowagie.text.Phrase("TOTAL " + tpEntry.getKey() + " (" + tpEntry.getValue().size()
                                    + " bon(s)) : " + formatMontant(totalTp), tpFont));
                    tot.setColspan(COLONNES_BON.length);
                    tot.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_RIGHT);
                    tot.setGrayFill(0.95f);
                    tot.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
                    table.addCell(tot);
                    document.add(table);
                    totalGroupe += totalTp;
                    nbreBonsGroupe += tpEntry.getValue().size();
                }
                if (parGroupe) {
                    com.lowagie.text.Paragraph pGroupe = new com.lowagie.text.Paragraph("TOTAL GROUPE "
                            + groupeEntry.getKey() + " (" + nbreBonsGroupe + " bon(s)) : " + formatMontant(totalGroupe),
                            tpFont);
                    pGroupe.setSpacingAfter(4f);
                    document.add(pGroupe);
                }
                totalGeneral += totalGroupe;
                nbreBonsGeneral += nbreBonsGroupe;
            }
            com.lowagie.text.Paragraph pTotal = new com.lowagie.text.Paragraph(
                    "TOTAL GENERAL (" + nbreBonsGeneral + " bon(s)) : " + formatMontant(totalGeneral), titre);
            pTotal.setSpacingBefore(6f);
            document.add(pTotal);
            document.close();
            return baos.toByteArray();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Construction du PDF liste des bons impossible", e);
            if (document.isOpen()) {
                document.close();
            }
            return new byte[0];
        }
    }

    /** Libelle des bons dont l'organisme n'est dans aucun groupe : toujours en dernier dans le recapitulatif. */
    static final String SANS_GROUPE = "SANS GROUPE";

    /** Ordre des groupes du recapitulatif : alphabetique, « SANS GROUPE » en dernier. */
    static final java.util.Comparator<String> ORDRE_GROUPES = (a, b) -> {
        boolean sa = SANS_GROUPE.equals(a), sb = SANS_GROUPE.equals(b);
        if (sa != sb) {
            return sa ? 1 : -1;
        }
        return a.compareTo(b);
    };

    /**
     * Demande du 02/12 : groupe -> tiers payant -> { nombre de bons, montant attendu }. Chaque bon compte une fois,
     * dans le groupe de son organisme (« SANS GROUPE » sinon) ; groupes et organismes en ordre alphabetique.
     */
    static Map<String, Map<String, long[]>> recapitulatif(List<BonsDTO> bons) {
        Map<String, Map<String, long[]>> recap = new java.util.TreeMap<>(ORDRE_GROUPES);
        for (BonsDTO bon : bons) {
            String groupe = bon.getGroupeLibelle() != null && !bon.getGroupeLibelle().trim().isEmpty()
                    ? bon.getGroupeLibelle() : SANS_GROUPE;
            String tp = bon.getTiersPayantLibelle() == null ? "" : bon.getTiersPayantLibelle();
            long[] ligne = recap.computeIfAbsent(groupe, k -> new java.util.TreeMap<>()).computeIfAbsent(tp,
                    k -> new long[2]);
            ligne[0]++;
            ligne[1] += bon.getIntPRICE();
        }
        return recap;
    }

    @Override
    public byte[] buildRecapPdf(BonsParam bonsParam, String entete, String periode, String imprimePar) {
        Map<String, Map<String, long[]>> recap = recapitulatif(listAllBons(bonsParam));
        com.lowagie.text.Document document = new com.lowagie.text.Document(com.lowagie.text.PageSize.A4, 24, 24, 24,
                34);
        java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
        try {
            com.lowagie.text.pdf.PdfWriter.getInstance(document, baos)
                    .setPageEvent(new rest.report.pdf.PageSurTotal("Récapitulatif des bons par groupe"));
            document.open();
            com.lowagie.text.Font titre = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 9);
            com.lowagie.text.Font sousTitre = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA, 7);
            com.lowagie.text.Font groupeFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 9, java.awt.Color.WHITE);
            com.lowagie.text.Font headFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);
            com.lowagie.text.Font cellFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA, 8);
            com.lowagie.text.Font totalFont = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);

            document.add(new com.lowagie.text.Paragraph(entete, titre));
            document.add(new com.lowagie.text.Paragraph("RÉCAPITULATIF DES BONS PAR GROUPE - " + periode, sousTitre));
            document.add(new com.lowagie.text.Paragraph("Imprimé par : " + imprimePar, sousTitre));
            document.add(com.lowagie.text.Chunk.NEWLINE);

            long bonsGeneral = 0, montantGeneral = 0;
            for (Map.Entry<String, Map<String, long[]>> g : recap.entrySet()) {
                com.lowagie.text.pdf.PdfPTable table = new com.lowagie.text.pdf.PdfPTable(3);
                table.setWidthPercentage(100);
                table.setWidths(new float[] { 60f, 15f, 25f });
                table.setSpacingBefore(6f);
                table.setHeaderRows(2);
                com.lowagie.text.pdf.PdfPCell bandeau = new com.lowagie.text.pdf.PdfPCell(
                        new com.lowagie.text.Phrase("GROUPE : " + g.getKey(), groupeFont));
                bandeau.setColspan(3);
                bandeau.setBackgroundColor(new java.awt.Color(52, 73, 94));
                bandeau.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
                bandeau.setPadding(4f);
                table.addCell(bandeau);
                String[] titres = { "Tiers payant", "Nombre de bons", "Montant attendu" };
                for (int i = 0; i < titres.length; i++) {
                    com.lowagie.text.pdf.PdfPCell hc = celluleBon(titres[i], headFont, i > 0);
                    hc.setGrayFill(0.88f);
                    table.addCell(hc);
                }
                long bonsGroupe = 0, montantGroupe = 0;
                for (Map.Entry<String, long[]> tp : g.getValue().entrySet()) {
                    table.addCell(celluleBon(tp.getKey(), cellFont, false));
                    table.addCell(celluleBon(String.valueOf(tp.getValue()[0]), cellFont, true));
                    table.addCell(celluleBon(formatMontant(tp.getValue()[1]), totalFont, true));
                    bonsGroupe += tp.getValue()[0];
                    montantGroupe += tp.getValue()[1];
                }
                String[] total = { "TOTAL GROUPE " + g.getKey() + " (" + g.getValue().size() + " tiers payant(s))",
                        String.valueOf(bonsGroupe), formatMontant(montantGroupe) };
                for (int i = 0; i < total.length; i++) {
                    com.lowagie.text.pdf.PdfPCell tc = celluleBon(total[i], totalFont, i > 0);
                    tc.setGrayFill(0.95f);
                    table.addCell(tc);
                }
                document.add(table);
                bonsGeneral += bonsGroupe;
                montantGeneral += montantGroupe;
            }
            com.lowagie.text.Paragraph pTotal = new com.lowagie.text.Paragraph("TOTAL GENERAL (" + recap.size()
                    + " groupe(s), " + bonsGeneral + " bon(s)) : " + formatMontant(montantGeneral), titre);
            pTotal.setSpacingBefore(8f);
            document.add(pTotal);
            document.close();
            return baos.toByteArray();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Construction du recapitulatif des bons par groupe impossible", e);
            if (document.isOpen()) {
                document.close();
            }
            return new byte[0];
        }
    }

    /** Colonnes de l'etat des bons : le montant attendu suit le taux (point 14). */
    /** Puce et taille du nom du tiers payant en tete de chaque tableau (demande du 18/12). */
    static final String PUCE_TIERS_PAYANT = "\u2022 ";
    static final float TAILLE_TIERS_PAYANT = 11f;

    private static final String[] COLONNES_BON = { "Date", "Ticket", "N° bon", "Assuré principal", "Bénéficiaire",
            "Matricule", "%", "Montant attendu" };

    /*
     * Le numero de ticket et le numero de bon tiennent sur une seule ligne : ils etaient coupes en deux, ce qui rendait
     * la colonne illisible.
     */
    private static final float[] LARGEURS_BON = { 8f, 10f, 9f, 13f, 13f, 7f, 3f, 12f };

    /** Cellule sans quadrillage, alignee a droite pour les nombres. */
    private static com.lowagie.text.pdf.PdfPCell celluleBon(String texte, com.lowagie.text.Font police,
            boolean aDroite) {
        com.lowagie.text.pdf.PdfPCell cellule = new com.lowagie.text.pdf.PdfPCell(
                new com.lowagie.text.Phrase(texte, police));
        cellule.setBorder(com.lowagie.text.Rectangle.NO_BORDER);
        cellule.setPadding(2f);
        if (aDroite) {
            cellule.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_RIGHT);
        }
        return cellule;
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static String formatMontant(long montant) {
        return String.format(java.util.Locale.ROOT, "%,d", montant).replace(',', ' ') + " F";
    }

    /** Produits (cip, libelle, quantite, montant) de chaque vente, en une seule requete par lot d'identifiants. */
    private Map<String, List<String[]>> produitsParVente(List<String> venteIds) {
        Map<String, List<String[]>> map = new java.util.HashMap<>();
        if (venteIds == null || venteIds.isEmpty()) {
            return map;
        }
        final int CHUNK = 500;
        for (int i = 0; i < venteIds.size(); i += CHUNK) {
            List<String> chunk = venteIds.subList(i, Math.min(venteIds.size(), i + CHUNK));
            try {
                @SuppressWarnings("unchecked")
                List<Object[]> rows = em.createNativeQuery(
                        "SELECT d.lg_PREENREGISTREMENT_ID, f.int_CIP, f.str_NAME, d.int_QUANTITY, d.int_PRICE"
                                + " FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                                + " WHERE d.lg_PREENREGISTREMENT_ID IN (:ids) ORDER BY f.str_NAME")
                        .setParameter("ids", chunk).getResultList();
                for (Object[] r : rows) {
                    map.computeIfAbsent((String) r[0], k -> new ArrayList<>())
                            .add(new String[] { r[1] == null ? "" : r[1].toString(),
                                    r[2] == null ? "" : r[2].toString(),
                                    r[3] == null ? "0" : String.valueOf(((Number) r[3]).intValue()),
                                    r[4] == null ? "0" : String.valueOf(((Number) r[4]).intValue()) });
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Lecture des produits des bons impossible", e);
            }
        }
        return map;
    }

    private Pair<LocalDateTime, LocalDateTime> buildDateParams(BonsParam bonsParam) {
        LocalDate dts = StringUtils.isNotEmpty(bonsParam.getDtStart()) ? LocalDate.parse(bonsParam.getDtStart())
                : LocalDate.now();
        LocalTime hs = StringUtils.isNotEmpty(bonsParam.getHStart())
                ? LocalTime.parse(bonsParam.getHStart(), DateTimeFormatter.ofPattern("HH:mm")) : LocalTime.MIN;
        LocalDateTime dtStart = dts.atTime(hs);

        LocalDate dtE = StringUtils.isNotEmpty(bonsParam.getDtEnd()) ? LocalDate.parse(bonsParam.getDtEnd())
                : LocalDate.now();
        LocalTime hE = StringUtils.isNotEmpty(bonsParam.getHEnd())
                ? LocalTime.parse(bonsParam.getHEnd(), DateTimeFormatter.ofPattern("HH:mm")) : LocalTime.MAX;
        LocalDateTime dtEnd = dtE.atTime(hE);
        return Pair.of(dtStart, dtEnd);
    }

}
