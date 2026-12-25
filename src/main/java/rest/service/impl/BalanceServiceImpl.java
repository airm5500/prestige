package rest.service.impl;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.GenericDTO;
import commonTasks.dto.SummaryDTO;
import commonTasks.dto.TableauBaordPhDTO;
import commonTasks.dto.TableauBaordSummary;
import commonTasks.dto.TvaDTO;
import commonTasks.dto.VenteReglementReportDTO;
import dal.TParameters;
import dal.enumeration.TypeTransaction;

import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAccessor;
import java.util.Collections;
import java.util.Comparator;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.Tuple;

import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import rest.service.BalanceService;
import rest.service.dto.BalanceParamsDTO;
import rest.service.dto.BalanceVenteItemDTO;
import rest.service.dto.EtatAnnuelDTO;
import rest.service.dto.EtatAnnuelWrapperDTO;
import rest.service.dto.ModeReglementMontantDTO;
import util.Constant;
import util.DateConverter;
import dal.TEmplacement;
import java.io.FileInputStream;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.inject.Inject;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.MagasinService;
import util.FunctionUtils;

/**
 * @author koben
 */
@Stateless
public class BalanceServiceImpl implements BalanceService {

    private static final Logger LOG = Logger.getLogger(BalanceServiceImpl.class.getName());
    /*
     * Unites gratuites (18/12, fatima) : la part UG deduite est celle ENREGISTREE avec la vente (mvttransaction
     * .montantttcug, posee a la vente seulement si KEY_CHECK_UG etait actif), et non plus un recalcul depuis les lignes
     * (int_UG x prix). Les ventes d'avant l'activation (part enregistree a 0) gardent leurs chiffres : activer le
     * parametre sur un site ne modifie plus le passe. Une vente servie en partie deduit sa part enregistree, pas les UG
     * de ses lignes. Une vente n'a qu'un mouvement (index unique sur pkey) : la somme ne double rien. TVAS_SQL, ventile
     * par taux depuis les lignes, repartit la part enregistree de chaque vente sur ses lignes comptees au prorata de
     * leurs UG : la repartition par taux reste egale au net de la balance (contre-verification Codex, tour 2).
     */
    private static final String BALANCE_SQL_QUERY = "SELECT %s %s m.`typeTransaction`  AS typeVente, m.`typeReglementId` AS typeReglement ,SUM(m.montant) AS montantTTC,"
            + "SUM(m.`montantNet`) AS montantNet,SUM(m.`montantCredit`) AS montantCredit,SUM(m.`montantRemise`) AS montantRemise, SUM(CASE WHEN m.flag_id IS NOT NULL THEN m.`montantAcc` ELSE 0 END) AS flagedAmount,"
            + " SUM(m.`montantRegle`) AS montantRegle, SUM(m.`montantPaye`) AS montantPaye,SUM(m.`montantRestant`) AS montantDiffere,SUM(sqlQ.montantTTCDetatil) AS montantTTCDetatil,SUM(sqlQ.montantTTCDetatilReal) AS montantTTCDetatilReal,SUM(sqlQ.montantAChat) AS montantAChat, "
            + " SUM(m.`montantttcug`) AS montantUg,SUM(sqlQ.montantAchatDetatilToRemove) AS montantAchatDetatilToRemove,SUM(sqlQ.montantTTCDetatilToRemove) AS montantTTCDetatilToRemove,SUM(sqlQ.montantTva) AS montantTva,SUM(sqlQ.montantTvaToRemove) AS montantTvaToRemove,SUM(sqlQ.montantAchatUg) AS montantAchatUg,SUM(sqlQ.montantRemiseDetail) AS montantRemiseDetail, SUM(sqlQ.montantTvaUg) AS montantTvaUg,"
            + " SUM(CASE WHEN p.`int_PRICE` <0 OR p.`b_IS_CANCEL`=1 THEN 0 ELSE 1 END) AS totalVente,SUM(m.`avoidAmount`) AS avoidAmount,SUM(m.`montantAcc`) AS montantAcc "
            + " FROM  mvttransaction m,t_preenregistrement p,(SELECT d.`lg_PREENREGISTREMENT_ID` AS idVente,"
            + " SUM(d.`int_PRICE`) AS montantTTCDetatilReal,SUM(d.`int_QUANTITY`*d.`prixAchat`) AS montantAChat,SUM(d.`int_UG`*d.`int_PRICE_UNITAIR`) AS montantUg,SUM(d.`montantTva`) AS montantTva,SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN d.`montantTva` ELSE 0 END) AS montantTvaToRemove "
            + ",SUM(d.`int_UG`*d.`prixAchat`) AS montantAchatUg,SUM(d.`int_PRICE_REMISE`) AS montantRemiseDetail,SUM(d.montanttvaug) AS montantTvaUg , SUM(CASE WHEN d.`bool_ACCOUNT` THEN d.`int_PRICE` ELSE 0 END) AS montantTTCDetatil,"
            + " SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN d.`int_PRICE` ELSE 0 END) AS montantTTCDetatilToRemove,SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN (d.`prixAchat`*d.`int_QUANTITY`) ELSE 0 END) AS montantAchatDetatilToRemove "
            // Retour des tests du 09/09 : la sous-requete agregeait TOUTES les lignes de detail de la base a chaque
            // appel (aucune borne de date) ; sur trois ans d'historique l'analyse comparative mettait plus d'une
            // minute. La sous-requete est bornee sur la meme periode que la requete principale : memes lignes
            // retenues, donc memes chiffres, mais un balayage limite a la periode.
            + " FROM t_preenregistrement_detail d JOIN t_preenregistrement p2 ON p2.`lg_PREENREGISTREMENT_ID`=d.`lg_PREENREGISTREMENT_ID`"
            + " WHERE p2.`dt_UPDATED` >= ?3 AND p2.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) GROUP BY d.`lg_PREENREGISTREMENT_ID`  ) AS sqlQ  WHERE  sqlQ.idVente=p.`lg_PREENREGISTREMENT_ID` AND m.pkey=p.lg_PREENREGISTREMENT_ID AND  p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed' AND p.`lg_TYPE_VENTE_ID` <> ?1 AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement} GROUP BY typeVente,typeReglement %s %s";

    private static final String RAPPORT_SQL_QUERY = "SELECT m.`typeMvtCaisseId` AS typeMvtCaisse, m.`typeTransaction`  AS typeVente, m.`typeReglementId` AS typeReglement ,SUM(m.montant) AS montantTTC,"
            + "SUM(m.`montantNet`) AS montantNet,SUM(m.`montantCredit`) AS montantCredit,SUM(m.`montantRemise`) AS montantRemise, SUM(CASE WHEN m.flag_id IS NOT NULL THEN m.`montantAcc` ELSE 0 END) AS flagedAmount,"
            + " SUM(m.`montantRegle`) AS montantRegle, SUM(m.`montantPaye`) AS montantPaye,SUM(m.`montantRestant`) AS montantDiffere,SUM(sqlQ.montantTTCDetatil) AS montantTTCDetatil,SUM(sqlQ.montantTTCDetatilReal) AS montantTTCDetatilReal,SUM(sqlQ.montantAChat) AS montantAChat, "
            + " SUM(m.`montantttcug`) AS montantUg,SUM(sqlQ.montantAchatDetatilToRemove) AS montantAchatDetatilToRemove,SUM(sqlQ.montantTTCDetatilToRemove) AS montantTTCDetatilToRemove,SUM(sqlQ.montantTva) AS montantTva,SUM(sqlQ.montantTvaToRemove) AS montantTvaToRemove,SUM(sqlQ.montantAchatUg) AS montantAchatUg,SUM(sqlQ.montantRemiseDetail) AS montantRemiseDetail, SUM(sqlQ.montantTvaUg) AS montantTvaUg,"
            + " SUM(CASE WHEN p.`int_PRICE` <0 OR p.`b_IS_CANCEL`=1 THEN 0 ELSE 1 END) AS totalVente,SUM(m.`avoidAmount`) AS avoidAmount,SUM(m.`montantAcc`) AS montantAcc "
            + " FROM  mvttransaction m,t_preenregistrement p,(SELECT d.`lg_PREENREGISTREMENT_ID` AS idVente,"
            + " SUM(d.`int_PRICE`) AS montantTTCDetatilReal,SUM(d.`int_QUANTITY`*d.`prixAchat`) AS montantAChat,SUM(d.`int_UG`*d.`int_PRICE_UNITAIR`) AS montantUg,SUM(d.`montantTva`) AS montantTva,SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN d.`montantTva` ELSE 0 END) AS montantTvaToRemove "
            + ",SUM(d.`int_UG`*d.`prixAchat`) AS montantAchatUg,SUM(d.`int_PRICE_REMISE`) AS montantRemiseDetail,SUM(d.montanttvaug) AS montantTvaUg , SUM(CASE WHEN d.`bool_ACCOUNT` THEN d.`int_PRICE` ELSE 0 END) AS montantTTCDetatil,"
            + " SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN d.`int_PRICE` ELSE 0 END) AS montantTTCDetatilToRemove,SUM(CASE WHEN d.`bool_ACCOUNT` IS FALSE THEN (d.`prixAchat`*d.`int_QUANTITY`) ELSE 0 END) AS montantAchatDetatilToRemove "
            // Retour des tests du 09/09 : la sous-requete agregeait TOUTES les lignes de detail de la base a chaque
            // appel (aucune borne de date) ; sur trois ans d'historique l'analyse comparative mettait plus d'une
            // minute. La sous-requete est bornee sur la meme periode que la requete principale : memes lignes
            // retenues, donc memes chiffres, mais un balayage limite a la periode.
            + " FROM t_preenregistrement_detail d JOIN t_preenregistrement p2 ON p2.`lg_PREENREGISTREMENT_ID`=d.`lg_PREENREGISTREMENT_ID`"
            + " WHERE p2.`dt_UPDATED` >= ?3 AND p2.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) GROUP BY d.`lg_PREENREGISTREMENT_ID`  ) AS sqlQ  WHERE  sqlQ.idVente=p.`lg_PREENREGISTREMENT_ID` AND m.pkey=p.lg_PREENREGISTREMENT_ID AND  p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed' AND p.`lg_TYPE_VENTE_ID` <> ?1 AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement} GROUP BY typeVente,typeReglement ,typeMvtCaisse";

    private static final String OTHER_MVT_SQL_QUERY = "SELECT m.`typeMvtCaisseId` AS typeMvtCaisse, SUM(m.montant) AS montantTTC, COUNT(*) AS nombre, SUM(CASE WHEN m.`typeReglementId` = '1' THEN m.montant ELSE 0 END) AS montantEsp FROM  mvttransaction m WHERE m.mvtdate BETWEEN ?1 AND ?2 AND m.`typeTransaction` >2  AND m.`lg_EMPLACEMENT_ID` =?3  GROUP BY m.`typeMvtCaisseId` ";

    private static final String BONS_SQL_QUERY = "SELECT  SUM(m.montant) AS montant FROM  mvttransaction m WHERE m.mvtdate BETWEEN ?1 AND ?2 AND m.`typeTransaction` =2  AND m.`lg_EMPLACEMENT_ID` =?3 ";
    private static final String EXCLUDE_STATEMENT = " AND  p.`lg_PREENREGISTREMENT_ID`  NOT IN (SELECT v.preenregistrement_id FROM vente_exclu v) ";

    private static final String TVAS_SQL = "SELECT {byDay} SUM(d.int_PRICE) AS montantTTC,"
            // part UG enregistree de la vente, repartie sur ses lignes COMPTEES dans le CA au prorata de leurs UG : la
            // somme
            // vaut la part enregistree (calculee a la vente sur ces seules lignes). Sous-requete correlee evaluee pour
            // les
            // seules lignes portant des UG d'une vente ayant une part enregistree (mesure : 1 an = duree de la v1).
            // Diviseur
            // nul (UG sans valeur) : rien a repartir, 0 et non NULL (sinon buildTva tombe ; Codex tour 4, vente I du
            // test).
            + " ROUND(SUM(CASE WHEN m.`montantttcug` <> 0 AND d.int_UG <> 0 THEN COALESCE(d.int_UG*d.int_PRICE_UNITAIR*m.`montantttcug`/(SELECT NULLIF(SUM(x.int_UG*x.int_PRICE_UNITAIR),0) FROM t_preenregistrement_detail x WHERE x.lg_PREENREGISTREMENT_ID=d.lg_PREENREGISTREMENT_ID AND x.int_UG <> 0 AND x.bool_ACCOUNT), 0) ELSE 0 END), 0) AS montantUg,"
            + "d.valeurTva AS valeurTva FROM t_preenregistrement_detail d,t_preenregistrement p{indexDate},t_user u ,mvttransaction m WHERE p.lg_PREENREGISTREMENT_ID=d.lg_PREENREGISTREMENT_ID AND p.`lg_PREENREGISTREMENT_ID`=m.pkey  AND  {ligneCa} "
            + " AND p.lg_TYPE_VENTE_ID <> ?1 AND p.str_STATUT='is_Closed'  AND p.imported=0 AND p.dt_UPDATED >= ?2 AND p.dt_UPDATED < DATE_ADD(?3, INTERVAL 1 DAY) AND p.lg_USER_ID=u.lg_USER_ID AND u.lg_EMPLACEMENT_ID=?4 {excludeStatement} {tvaVnoOnly} GROUP BY d.`valeurTva` {groupByDay}";

    private static final String AMOUNT_TO_REMOVE = "SELECT COALESCE(SUM(m.`montantAcc`),0) AS montantAcc, COALESCE(SUM(m.`montant`),0) AS montant FROM mvttransaction m,t_preenregistrement p WHERE m.flag IS TRUE AND m.flag_id IS NULL AND m.`typeTransaction` =0  AND p.imported=0 AND p.`lg_PREENREGISTREMENT_ID`=m.pkey AND p.`dt_UPDATED` >= ?1 AND p.`dt_UPDATED` < DATE_ADD(?2, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed' AND p.`lg_TYPE_VENTE_ID` <> ?3 AND m.`lg_EMPLACEMENT_ID` =?4 ";

    private static final String TVA_VNO_ONLY = " AND m.`typeTransaction` =0 ";
    private static final String BY_DAY = " DATE_FORMAT(p.`dt_UPDATED`,'%Y-%m-%d' ) AS mvtDate ,";
    private static final String GROUP_BY_DAY = " ,mvtDate ";
    private static final String TVA_DATE_PATERN = "dd/MM/yyyy";

    private static final String TABLEAU_BOARD_SQL = "SELECT DATE_FORMAT(p.`dt_UPDATED`,'%Y-%m-%d' ) AS mvtDate , SUM(m.montant) AS montantTTC,SUM(m.`montantNet`) AS montantNet,SUM(m.`montantCredit`) AS montantCredit,SUM(m.`montantRemise`) AS montantRemise,SUM(CASE WHEN m.flag_id IS NOT NULL THEN m.`montantAcc` ELSE 0 END) AS flagedAmount,"
            + "SUM(m.`montantRegle`) AS montantRegle, SUM(m.`montantPaye`) AS montantPaye,SUM(m.`montantRestant`) AS montantDiffere,SUM(sqlQ.montantTTCDetatil) AS montantTTCDetatil,SUM(sqlQ.montantTTCDetatilToRemove) AS montantTTCDetatilToRemove,SUM(sqlQ.montantHorsCaNet) AS montantHorsCaNet,SUM(m.`montantttcug`) AS montantUg,SUM(sqlQ.montantRemiseDetail) AS montantRemiseDetail,  SUM(CASE  WHEN p.`int_PRICE` <0 OR p.`b_IS_CANCEL`=1 THEN 0 ELSE 1 END) AS totalVente,SUM(m.`avoidAmount`) AS avoidAmount,SUM(m.`montantAcc`) AS montantAcc  FROM  mvttransaction m,t_preenregistrement p,(SELECT d.`lg_PREENREGISTREMENT_ID` AS idVente, SUM(d.`int_PRICE`) AS montantTTCDetatilReal,SUM(d.`int_UG`*d.`int_PRICE_UNITAIR`) AS montantUg,"
            // Menus par paire du 18/12 : toutes les ventes sont jointes (une vente entierement hors CA est une vente,
            // comptee dans le nombre de clients) ; {ligneCa} dit quelles lignes comptent dans le CA ; le hors CA net
            // (prix moins remise des lignes non comptees) est retire du net de la vente, quel que soit son type.
            + " SUM(CASE WHEN {ligneCa} THEN d.`int_PRICE` ELSE 0 END) AS montantTTCDetatil,"
            + " SUM(CASE WHEN {ligneCa} THEN 0 ELSE d.`int_PRICE` END) AS montantTTCDetatilToRemove,"
            + " SUM(CASE WHEN {ligneCa} THEN 0 ELSE d.`int_PRICE` - IFNULL(d.`int_PRICE_REMISE`, 0) END) AS montantHorsCaNet,"
            + " SUM(d.`int_PRICE_REMISE`) AS montantRemiseDetail FROM t_preenregistrement_detail d JOIN t_preenregistrement p2 ON p2.`lg_PREENREGISTREMENT_ID`=d.`lg_PREENREGISTREMENT_ID` WHERE p2.`dt_UPDATED` >= ?3 AND p2.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p2.`str_STATUT`='is_Closed' AND p2.imported=0 AND p2.`lg_TYPE_VENTE_ID` <> ?1 GROUP BY d.`lg_PREENREGISTREMENT_ID`  ) AS sqlQ  WHERE  sqlQ.idVente=p.`lg_PREENREGISTREMENT_ID` AND m.pkey=p.lg_PREENREGISTREMENT_ID AND  p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed'  AND p.imported=0 AND p.`lg_TYPE_VENTE_ID` <> ?1 AND m.`lg_EMPLACEMENT_ID` =?2  {excludeStatement}  GROUP BY mvtDate";
    private static final String TABLEAU_BOARD_SQL_ACHATS = "SELECT m.mvtdate AS mvtDate ,SUM(m.montant) AS montant,gf.libelle FROM mvttransaction m JOIN t_grossiste g ON m.grossisteId=g.`lg_GROSSISTE_ID` LEFT JOIN groupefournisseur gf ON g.`groupeId`=gf.id WHERE m.mvtdate >= ?1 AND m.mvtdate < DATE_ADD(?2, INTERVAL 1 DAY) AND m.`typeTransaction` =2 AND m.`lg_EMPLACEMENT_ID` =?3  GROUP BY m.`grossisteId`,mvtdate ORDER BY mvtDate";

    private static final String FLAGED_AMOUNT = "SELECT COALESCE(SUM(m.`montantAcc`),0) AS montantAcc  FROM  mvttransaction m,t_preenregistrement p where p.`lg_PREENREGISTREMENT_ID`=m.pkey AND p.dt_UPDATED >= ?1 AND p.dt_UPDATED < DATE_ADD(?2, INTERVAL 1 DAY)  AND m.flag_id IS NOT NULL AND p.imported=0 ";
    private static final String FLAGED_AMOUNT_GROUP_BY_DAY = "SELECT m.mvtdate AS mvtdate,COALESCE(SUM(m.`montantAcc`),0) AS montantAcc  FROM  mvttransaction m,t_preenregistrement p where p.`lg_PREENREGISTREMENT_ID`=m.pkey AND p.dt_UPDATED >= ?1 AND p.dt_UPDATED < DATE_ADD(?2, INTERVAL 1 DAY)  AND m.flag_id IS NOT NULL  AND p.imported=0 GROUP BY mvtdate";

    private static final String STAT_LAST_THREE_YEARS = "SELECT YEAR(p.`dt_UPDATED`) AS annee, MONTH(p.`dt_UPDATED`) AS mois,SUM(d.int_PRICE) AS montantTTC FROM t_preenregistrement_detail d,t_preenregistrement p,t_user u ,mvttransaction m WHERE p.lg_PREENREGISTREMENT_ID=d.lg_PREENREGISTREMENT_ID AND p.`lg_PREENREGISTREMENT_ID`=m.pkey  AND  d.`bool_ACCOUNT` "
            + " AND p.lg_TYPE_VENTE_ID <> ?1 AND p.str_STATUT='is_Closed'  AND p.imported=0 AND YEAR(p.dt_UPDATED)  BETWEEN ?2 AND ?3 AND p.lg_USER_ID=u.lg_USER_ID AND u.lg_EMPLACEMENT_ID=?4 GROUP BY annee,mois ";

    private static final String TYPE_REGELEMENT_QUERY = "SELECT SUM(vr.flaged_amount) AS flaged_amount, p.`lg_TYPE_VENTE_ID` AS typeVente, r.`str_NAME` AS libelle, vr.type_regelement AS typeReglement,SUM(vr.montant) AS montant,SUM(vr.montant_attentu) AS montant_attendu,SUM(vr.ug_amount) AS ug_amount,SUM(vr.ug_amount_net) AS ug_amount_net,SUM(vr.amount_non_ca) AS amount_non_ca,COUNT(DISTINCT vr.vente_id) AS ventes FROM  vente_reglement vr JOIN t_preenregistrement p ON p.`lg_PREENREGISTREMENT_ID`=vr.vente_id JOIN mvttransaction m ON m.pkey=p.`lg_PREENREGISTREMENT_ID` JOIN t_type_reglement r ON r.`lg_TYPE_REGLEMENT_ID`=vr.type_regelement WHERE p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed'  AND p.`lg_TYPE_VENTE_ID` <>  ?1  AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement}  GROUP BY typeReglement,typeVente ";

    private static final String TYPE_REGELEMENT_QUERY_BY_DAY = "SELECT DATE_FORMAT(p.`dt_UPDATED`,'%Y-%m-%d') AS mvtDate, SUM(vr.flaged_amount) AS flaged_amount, p.`lg_TYPE_VENTE_ID` AS typeVente, r.`str_NAME` AS libelle, vr.type_regelement AS typeReglement,SUM(vr.montant) AS montant,SUM(vr.montant_attentu) AS montant_attendu,SUM(vr.ug_amount) AS ug_amount,SUM(vr.ug_amount_net) AS ug_amount_net,SUM(vr.amount_non_ca) AS amount_non_ca,COUNT(DISTINCT vr.vente_id) AS ventes FROM  vente_reglement vr JOIN t_preenregistrement p ON p.`lg_PREENREGISTREMENT_ID`=vr.vente_id JOIN mvttransaction m ON m.pkey=p.`lg_PREENREGISTREMENT_ID` JOIN t_type_reglement r ON r.`lg_TYPE_REGLEMENT_ID`=vr.type_regelement WHERE p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed'  AND p.`lg_TYPE_VENTE_ID` <>  ?1  AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement}  GROUP BY mvtDate,typeReglement,typeVente ";

    private final Comparator<TableauBaordPhDTO> comparator = Comparator.comparing(TableauBaordPhDTO::getMvtDate);

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Inject
    private MagasinService magasinService; // Injection du service

    @Override
    public List<BalanceDTO> buildBalanceFromPreenregistrement(BalanceParamsDTO balanceParams) {
        return construireBalances(balanceParams).getBalances();
    }

    /**
     * Les lignes VNO / VO de la balance, ET ce qu'elles ont coute a calculer : les montants par mode de reglement
     * (retour du 09/09, point 4). Les deux sortent du meme passage, pour que la ventilation affichee sous la grille
     * soit exactement celle des lignes au-dessus.
     */
    private GenericDTO construireBalances(BalanceParamsDTO balanceParams) {
        return construireBalances(balanceParams, lireSource(balanceParams));
    }

    /**
     * Les lignes brutes de la balance sur la periode, lues dans l'ordre d'avant : ventes, modes de reglement, montant a
     * retirer (seulement s'il y a des ventes comptant), achats, autres mouvements de caisse.
     */
    @Override
    public SourceBalance lireSource(BalanceParamsDTO balanceParams) {
        boolean[] echec = { false };
        boolean[] avant = ECHEC_LECTURE.get();
        ECHEC_LECTURE.set(echec);
        try {
            SourceBalance s = lireSourceSansControle(balanceParams);
            return echec[0] ? new SourceBalance(s.getVentes(), s.getReglements(), s.getARetirer(), s.getAchats(),
                    s.getAutresMouvements(), false) : s;
        } finally {
            if (avant == null) {
                ECHEC_LECTURE.remove();
            } else {
                ECHEC_LECTURE.set(avant);
            }
        }
    }

    /**
     * Plan du 29/11, point 1 : les lectures de la source rendent une liste vide (ou null) quand elles echouent, comme
     * avant ; l'echec est note ici pour que la source ne soit jamais gardee et reprise comme un mois sans activite.
     */
    private static final ThreadLocal<boolean[]> ECHEC_LECTURE = new ThreadLocal<>();

    private static void signalerEchec() {
        boolean[] e = ECHEC_LECTURE.get();
        if (e != null) {
            e[0] = true;
        }
    }

    /**
     * Plan du 29/11, point 1 : ce qui, en plus des dates et de l'emplacement, change la source d'une periode (la prise
     * en compte des montants signales) ; null pour un depot d'extension, dont le perimetre depend de ses mouvements :
     * ses mois ne sont jamais repris.
     */
    @Override
    public String reglageSource(String emplacementId) {
        if (estDepotExtension(emplacementId)) {
            return null;
        }
        return isNormalUse() ? "normal" : "signale";
    }

    private SourceBalance lireSourceSansControle(BalanceParamsDTO balanceParams) {
        List<Tuple> ventes = !balanceParams.isToPrint() ? fetchPreenregistrements(balanceParams, "", "", "", "")
                : fetchPreenregistrements(balanceParams, "", "", "m.`typeMvtCaisseId` AS typeMvtCaisse,",
                        ",typeMvtCaisse");
        List<Tuple> reglements = fetchByModeReglements(balanceParams);
        boolean comptant = ventes.stream().anyMatch(t -> {
            Object type = t.get("typeVente");
            return type instanceof Number && ((Number) type).intValue() == 0;
        });
        BigDecimal[] aRetirer = comptant ? montantARetirer(balanceParams) : null;
        return new SourceBalance(ventes, reglements, aRetirer, montantBonsLivraison(balanceParams),
                autresMouvements(balanceParams));
    }

    /**
     * Plan du 29/11, point 2 : les familles de la periode pour l'onglet « Suivi panier moyen ». Memes ventes que la
     * balance (cloturees, hors depot, hors importees, ventes exclues retirees, perimetre du magasin) ; une vente compte
     * dans une famille si elle porte au moins une de ses lignes, sauf annulee ou negative (comme le nombre de ventes de
     * la balance) ; chiffre TTC = lignes comptabilisees. L'ensemble est repris de la balance de la meme periode.
     */
    @Override
    public JSONObject panierParFamille(BalanceParamsDTO balanceParams) {
        return panier(balanceParams, PANIER_FAMILLES_SQL, "Sans famille");
    }

    @Override
    public JSONObject panierParEmplacement(BalanceParamsDTO balanceParams) {
        return panier(balanceParams, PANIER_EMPLACEMENTS_SQL, "Sans emplacement");
    }

    /* retour du 06/12/2026 : familles ou emplacements, memes ventes, meme chiffre, meme ensemble */
    private JSONObject panier(BalanceParamsDTO balanceParams, String requete, String sansLibelle) {
        String sql = replacePlaceHolder(requete, balanceParams);
        @SuppressWarnings("unchecked")
        List<Tuple> lignes = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                .setParameter(2, balanceParams.getEmplacementId())
                .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd())).getResultList();
        List<PanierFamilles.Famille> familles = new ArrayList<>();
        for (Tuple t : lignes) {
            familles.add(new PanierFamilles.Famille(t.get("famille", String.class), t.get("code", String.class),
                    t.get("libelle", String.class), ((Number) t.get("ventes")).longValue(),
                    ((Number) t.get("ttc")).longValue()));
        }
        JSONObject resume = getBalanceVenteCaisseDataView(balanceParams).optJSONObject("metaData");
        return PanierFamilles.reponse(familles, resume == null ? 0L : resume.optLong("nbreVente", 0L),
                resume == null ? 0L : resume.optLong("montantTTC", 0L), sansLibelle);
    }

    private static final String PANIER_FAMILLES_SQL = "SELECT fa.lg_FAMILLEARTICLE_ID AS famille,"
            + " MAX(fa.str_CODE_FAMILLE) AS code, MAX(fa.str_LIBELLE) AS libelle,"
            + " COUNT(DISTINCT CASE WHEN p.`int_PRICE` >= 0 AND p.`b_IS_CANCEL` = 0 THEN p.`lg_PREENREGISTREMENT_ID` END) AS ventes,"
            + " COALESCE(SUM(CASE WHEN {ligneCa} THEN d.`int_PRICE` ELSE 0 END), 0) AS ttc"
            + " FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.`lg_PREENREGISTREMENT_ID`"
            + " JOIN t_preenregistrement_detail d ON d.`lg_PREENREGISTREMENT_ID` = p.`lg_PREENREGISTREMENT_ID`"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID"
            + " WHERE p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed'"
            + " AND p.`lg_TYPE_VENTE_ID` <> ?1 AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement}"
            + " GROUP BY fa.lg_FAMILLEARTICLE_ID";

    /** Retour du 06/12/2026 : meme lecture que les familles, repartie par emplacement du produit. */
    private static final String PANIER_EMPLACEMENTS_SQL = "SELECT z.lg_ZONE_GEO_ID AS famille,"
            + " MAX(z.str_CODE) AS code, MAX(z.str_LIBELLEE) AS libelle,"
            + " COUNT(DISTINCT CASE WHEN p.`int_PRICE` >= 0 AND p.`b_IS_CANCEL` = 0 THEN p.`lg_PREENREGISTREMENT_ID` END) AS ventes,"
            + " COALESCE(SUM(CASE WHEN {ligneCa} THEN d.`int_PRICE` ELSE 0 END), 0) AS ttc"
            + " FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.`lg_PREENREGISTREMENT_ID`"
            + " JOIN t_preenregistrement_detail d ON d.`lg_PREENREGISTREMENT_ID` = p.`lg_PREENREGISTREMENT_ID`"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
            + " WHERE p.`dt_UPDATED` >= ?3 AND p.`dt_UPDATED` < DATE_ADD(?4, INTERVAL 1 DAY) AND p.`str_STATUT`='is_Closed'"
            + " AND p.`lg_TYPE_VENTE_ID` <> ?1 AND m.`lg_EMPLACEMENT_ID` =?2 AND p.imported=0 {excludeStatement}"
            + " GROUP BY z.lg_ZONE_GEO_ID";

    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<SourceBalance> lireSourceAsync(BalanceParamsDTO balanceParams) {
        return new javax.ejb.AsyncResult<>(lireSource(balanceParams));
    }

    /**
     * La balance (meme JSON que {@link #getBalanceVenteCaisseDataView}) calculee sur des lignes deja lues : celles de
     * la periode, ou la fusion de celles des periodes disjointes qui la composent (demande du 29/11).
     */
    @Override
    public JSONObject vueDepuisSource(BalanceParamsDTO balanceParams, SourceBalance source) {
        return vue(balanceParams, donneesDepuisSource(balanceParams, source));
    }

    private GenericDTO construireBalances(BalanceParamsDTO balanceParams, SourceBalance source) {
        GenericDTO resultat = new GenericDTO();
        List<BalanceDTO> balances = new ArrayList<>();
        List<BalanceVenteItemDTO> dataVentes;
        if (!balanceParams.isToPrint()) {
            dataVentes = source.getVentes().stream().map(this::buildFromTuple).collect(Collectors.toList());
        } else {
            dataVentes = source.getVentes().stream().map(this::buildPdfDataFromTuple).collect(Collectors.toList());
        }

        Map<TypeTransaction, List<BalanceVenteItemDTO>> groupByTypeVente = dataVentes.stream()
                .collect(Collectors.groupingBy(BalanceVenteItemDTO::getTypeTransaction));
        List<VenteReglementReportDTO> reglements = source.getReglements().stream()
                .map(this::buildVenteReglementReportDTO).collect(Collectors.toList());
        boolean checkUgVno = ugDeduites(balanceParams) && !balanceParams.isShowAllAmount();
        boolean sansCoches = balanceParams.isSansCoches();
        resultat.setModesReglement(montantsParMode(reglements, checkUgVno, sansCoches));
        Map<String, List<VenteReglementReportDTO>> venteRegelementMap = reglements.stream()
                .collect(Collectors.groupingBy(VenteReglementReportDTO::getTypeVente));
        if (groupByTypeVente.containsKey(TypeTransaction.VENTE_COMPTANT)) {
            boolean checkUg = checkUgVno;
            List<BalanceVenteItemDTO> vnoData = groupByTypeVente.remove(TypeTransaction.VENTE_COMPTANT);
            BalanceDTO balanceVno = buildVenteBalance(vnoData, checkUg, balanceParams.isShowAllAmount(),
                    venteRegelementMap.remove(Constant.VENTE_COMPTANT_ID), sansCoches);

            balanceVno.setTypeVente(Constant.VENTE_COMPTANT);
            balanceVno.setBalanceId(balanceVno.getTypeVente());
            balanceVno.setMontantTTC((balanceVno.getMontantTTC() - montantARetirer(source.getARetirer())));
            balances.add(balanceVno);
        }
        if (groupByTypeVente.containsKey(TypeTransaction.VENTE_CREDIT)) {
            List<BalanceVenteItemDTO> vnoData = groupByTypeVente.remove(TypeTransaction.VENTE_CREDIT);

            BalanceDTO balanceVo = buildVenteBalance(vnoData, false, balanceParams.isShowAllAmount(),
                    venteRegelementMap.values().stream().flatMap(v -> v.stream()).collect(Collectors.toList()),
                    balanceParams.isSansCoches());

            balanceVo.setTypeVente(Constant.VENTE_ASSURANCE);
            balanceVo.setBalanceId(balanceVo.getTypeVente());
            balances.add(balanceVo);
        }
        resultat.setBalances(updatePourcent(balances));
        return resultat;
    }

    /**
     * Le montant encaisse par mode de reglement, avec la MEME formule que les colonnes especes / cheque / carte de la
     * balance (montant attendu, moins la part signalee, moins les UG quand ils sont exclus, moins le hors CA). La regle
     * des UG ne s'applique qu'aux ventes comptant, comme dans {@link #buildVenteBalance}.
     */
    private List<ModeReglementMontantDTO> montantsParMode(List<VenteReglementReportDTO> reglements, boolean checkUgVno,
            boolean sansCoches) {
        Map<String, ModeReglementMontantDTO> parMode = new java.util.LinkedHashMap<>();
        for (VenteReglementReportDTO r : reglements) {
            boolean checkUg = checkUgVno && Constant.VENTE_COMPTANT_ID.equals(r.getTypeVente());
            long montant = ((r.getMontantAttentu() - r.getFlagedAmount()) - (checkUg ? r.getUgNetAmount() : 0))
                    - (sansCoches ? r.getAmountNonCa() : 0);
            String modeId = r.getTypeReglement();
            ModeReglementMontantDTO mode = parMode.computeIfAbsent(modeId,
                    k -> new ModeReglementMontantDTO(k, libelleMode(k, r.getLibelle()), util.MobileMoney.est(k), 0));
            mode.ajouter(montant);
            // Retour des tests du 09/09 : le nombre de ventes reglees dans ce mode (comptant + credit).
            mode.ajouterVentes(r.getVentes());
        }
        return new ArrayList<>(parMode.values());
    }

    /** Les quatre modes classiques gardent un libelle lisible quel que soit celui de la base ; les autres le leur. */
    private static String libelleMode(String modeId, String libelleBase) {
        switch (modeId == null ? "" : modeId) {
        case Constant.MODE_ESP:
            return "Espèces";
        case Constant.MODE_CHEQUE:
            return "Chèque";
        case Constant.MODE_CB:
            return "Carte bancaire";
        case Constant.MODE_VIREMENT:
            return "Virement";
        default:
            return StringUtils.isBlank(libelleBase) ? String.valueOf(modeId) : libelleBase.trim();
        }
    }

    @Override
    public GenericDTO getBalanceVenteCaisseData(BalanceParamsDTO balanceParams) {
        return donneesDepuisSource(balanceParams, lireSource(balanceParams));
    }

    private GenericDTO donneesDepuisSource(BalanceParamsDTO balanceParams, SourceBalance source) {
        GenericDTO construit = construireBalances(balanceParams, source);
        long montantAchat = source.getAchats() == null ? 0 : source.getAchats().longValue();
        List<BalanceVenteItemDTO> othersTypeMvts = source.getAutresMouvements().stream()
                .map(this::buildFromTupleOtherMvt).collect(Collectors.toList());
        GenericDTO generic = buildBalance(construit.getBalances(), othersTypeMvts, montantAchat);
        generic.setModesReglement(construit.getModesReglement());
        generic.setMouvementsCaisse(othersTypeMvts);
        return generic;
    }

    @Override
    public JSONObject getBalanceVenteCaisseDataView(BalanceParamsDTO balanceParams) {
        return vue(balanceParams, this.getBalanceVenteCaisseData(balanceParams));
    }

    private JSONObject vue(BalanceParamsDTO balanceParams, GenericDTO generic) {
        SummaryDTO summary = generic.getSummary();
        List<BalanceDTO> balances = generic.getBalances();
        JSONObject json = FunctionUtils.returnData(balances, balances.size(), summary);
        // Retour du 09/09, point 4 : la ventilation voyage avec la balance, sous une cle a part. La grille
        // ne lit que data / metaData ; le document sous la grille lit « ventilation ».
        JSONObject ventilation = VentilationBalance.construire(balances, summary, generic.getModesReglement(),
                generic.getMouvementsCaisse());
        if (balanceParams.isAvecTva()) {
            // Retour des tests du 09/09 : la repartition du chiffre par taux de TVA, calculee par la statistique
            // TVA existante (memes bornes, meme emplacement), jointe au document de la balance.
            ventilation.put("tva", VentilationBalance.tva(statistiqueTvaPeriodique(balanceParams)));
        }
        json.put("ventilation", ventilation);
        return json;
    }

    /**
     * Retour des tests du 09/09 : le net TTC et le nombre de ventes par jour, sur le perimetre de la balance (ventes
     * cloturees, non importees, de l'emplacement, hors depot extension, hors exclues ; lignes comptees dans le CA,
     * remise deduite). Sert aux graphiques de l'analyse comparative : un seul passage, quelle que soit la periode.
     */
    private static final String CA_PAR_JOUR_SQL = "SELECT DATE(p.dt_UPDATED) AS jour,"
            + " SUM(CASE WHEN {ligneCa} THEN d.int_PRICE ELSE 0 END) - SUM(IFNULL(d.int_PRICE_REMISE,0)) AS montantNet,"
            + " COUNT(DISTINCT CASE WHEN p.int_PRICE < 0 OR p.b_IS_CANCEL = 1 THEN NULL ELSE p.lg_PREENREGISTREMENT_ID END) AS ventes"
            + " FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID"
            + " JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
            + " WHERE p.dt_UPDATED >= ?3 AND p.dt_UPDATED < DATE_ADD(?4, INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed'"
            + " AND p.lg_TYPE_VENTE_ID <> ?1 AND m.lg_EMPLACEMENT_ID = ?2 AND p.imported = 0 {excludeStatement}"
            + " GROUP BY jour ORDER BY jour";

    /** Les achats (bons de livraison) par jour, et la part tiers payant (credit) des ventes par jour. */
    private static final String ACHATS_PAR_JOUR_SQL = "SELECT m.mvtdate AS jour, SUM(m.montant) AS montant FROM mvttransaction m"
            + " WHERE m.mvtdate BETWEEN ?1 AND ?2 AND m.typeTransaction = 2 AND m.lg_EMPLACEMENT_ID = ?3 GROUP BY m.mvtdate";
    private static final String CREDIT_PAR_JOUR_SQL = "SELECT DATE(p.dt_UPDATED) AS jour, SUM(m.montantCredit) AS montant"
            + " FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID"
            + " WHERE p.dt_UPDATED >= ?3 AND p.dt_UPDATED < DATE_ADD(?4, INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed'"
            + " AND p.lg_TYPE_VENTE_ID <> ?1 AND m.lg_EMPLACEMENT_ID = ?2 AND p.imported = 0 {excludeStatement} GROUP BY jour";

    private static long nombre(Object o) {
        return o instanceof Number ? ((Number) o).longValue() : 0L;
    }

    /**
     * Retour des tests 3 : chaque jour porte aussi les achats, les especes, le mobile et la part tiers payant, pour que
     * le graphique de l'analyse puisse montrer chaque indicateur mois par mois ou jour par jour. Les trois series sont
     * calculees separement (et, pour l'analyse, en parallele) puis fusionnees jour par jour.
     */
    @Override
    public JSONArray chiffreParJour(BalanceParamsDTO balanceParams) {
        return fusionnerJours(java.util.Arrays.asList(serieCaParJour(balanceParams),
                serieCreditEtAchatsParJour(balanceParams), serieModesParJour(balanceParams)));
    }

    /** Fusion des series par jour : chaque serie apporte ses propres indicateurs, les jours sont tries. */
    public static JSONArray fusionnerJours(List<Map<String, JSONObject>> series) {
        Map<String, JSONObject> parJour = new java.util.TreeMap<>();
        for (Map<String, JSONObject> serie : series) {
            if (serie == null) {
                continue;
            }
            for (Map.Entry<String, JSONObject> e : serie.entrySet()) {
                JSONObject jour = parJour.computeIfAbsent(e.getKey(), k -> nouveauJour(k));
                for (String cle : e.getValue().keySet()) {
                    jour.put(cle, e.getValue().get(cle));
                }
            }
        }
        return new JSONArray(new ArrayList<>(parJour.values()));
    }

    /** Net TTC et nombre de ventes par jour. */
    @Override
    public Map<String, JSONObject> serieCaParJour(BalanceParamsDTO balanceParams) {
        Map<String, JSONObject> parJour = new java.util.TreeMap<>();
        try {
            Query query = em.createNativeQuery(replacePlaceHolder(CA_PAR_JOUR_SQL, balanceParams), Tuple.class)
                    .setParameter(1, Constant.DEPOT_EXTENSION).setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            for (Object o : query.getResultList()) {
                Tuple t = (Tuple) o;
                String jour = String.valueOf(t.get("jour"));
                parJour.computeIfAbsent(jour, k -> new JSONObject()).put("montantNet", nombre(t.get("montantNet")))
                        .put("ventes", nombre(t.get("ventes")));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "chiffre par jour", e);
        }
        return parJour;
    }

    /** Part tiers payant (credit) et achats par jour. */
    @Override
    public Map<String, JSONObject> serieCreditEtAchatsParJour(BalanceParamsDTO balanceParams) {
        Map<String, JSONObject> parJour = new java.util.TreeMap<>();
        try {
            Query credit = em.createNativeQuery(replacePlaceHolder(CREDIT_PAR_JOUR_SQL, balanceParams), Tuple.class)
                    .setParameter(1, Constant.DEPOT_EXTENSION).setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            for (Object o : credit.getResultList()) {
                Tuple t = (Tuple) o;
                parJour.computeIfAbsent(String.valueOf(t.get("jour")), k -> new JSONObject()).put("montantTp",
                        nombre(t.get("montant")));
            }
            Query achats = em.createNativeQuery(ACHATS_PAR_JOUR_SQL, Tuple.class)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()))
                    .setParameter(3, balanceParams.getEmplacementId());
            for (Object o : achats.getResultList()) {
                Tuple t = (Tuple) o;
                parJour.computeIfAbsent(String.valueOf(t.get("jour")), k -> new JSONObject()).put("montantAchat",
                        nombre(t.get("montant")));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "credit et achats par jour", e);
        }
        return parJour;
    }

    /** Especes et mobile money par jour, avec la formule des colonnes de la balance. */
    @Override
    public Map<String, JSONObject> serieModesParJour(BalanceParamsDTO balanceParams) {
        Map<String, JSONObject> parJour = new java.util.TreeMap<>();
        try {
            for (Map.Entry<String, List<VenteReglementReportDTO>> e : fetchByModeReglementsGroupByDay(balanceParams)
                    .entrySet()) {
                long especes = 0;
                long mobile = 0;
                for (VenteReglementReportDTO r : e.getValue()) {
                    long montant = (r.getMontantAttentu() - r.getFlagedAmount())
                            - (balanceParams.isSansCoches() ? r.getAmountNonCa() : 0);
                    if (Constant.MODE_ESP.equals(r.getTypeReglement())) {
                        especes += montant;
                    } else if (util.MobileMoney.est(r.getTypeReglement())) {
                        mobile += montant;
                    }
                }
                parJour.computeIfAbsent(e.getKey(), k -> new JSONObject()).put("montantEsp", especes)
                        .put("montantMobile", mobile);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "modes par jour", e);
        }
        return parJour;
    }

    /*
     * Retours des tests 3 : l'analyse comparative sur trois ans enchainait huit passages annuels puis les series du
     * graphique, l'un apres l'autre (1,65 min chez l'officine). Les memes calculs, strictement identiques, sont lances
     * en parallele : chaque appel asynchrone tourne sur son propre fil et sa propre connexion.
     */
    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<JSONObject> getBalanceVenteCaisseDataViewAsync(BalanceParamsDTO balanceParams) {
        return new javax.ejb.AsyncResult<>(getBalanceVenteCaisseDataView(balanceParams));
    }

    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<Map<String, JSONObject>> serieCaParJourAsync(BalanceParamsDTO balanceParams) {
        return new javax.ejb.AsyncResult<>(serieCaParJour(balanceParams));
    }

    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<Map<String, JSONObject>> serieCreditEtAchatsParJourAsync(
            BalanceParamsDTO balanceParams) {
        return new javax.ejb.AsyncResult<>(serieCreditEtAchatsParJour(balanceParams));
    }

    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<Map<String, JSONObject>> serieModesParJourAsync(BalanceParamsDTO balanceParams) {
        return new javax.ejb.AsyncResult<>(serieModesParJour(balanceParams));
    }

    private static JSONObject nouveauJour(String jour) {
        return new JSONObject().put("jour", jour).put("montantNet", 0L).put("ventes", 0L).put("montantTp", 0L)
                .put("montantAchat", 0L).put("montantEsp", 0L).put("montantMobile", 0L);
    }

    @Override
    public Map<TableauBaordSummary, List<TableauBaordPhDTO>> getTableauBoardData(BalanceParamsDTO balanceParams) {

        List<TableauBaordPhDTO> bons = buildBonAchats(fetchBonLivraisons(balanceParams), avoirsFournisseurParJour(
                LocalDate.parse(balanceParams.getDtStart()), LocalDate.parse(balanceParams.getDtEnd())));
        List<TableauBaordPhDTO> ventes = buildVente(fetchPreenregistrements(balanceParams), balanceParams);
        bons.addAll(ventes);

        if (!balanceParams.isByMonth()) {
            Map<LocalDate, List<TableauBaordPhDTO>> dailyData = bons.stream()
                    .collect(Collectors.groupingBy(TableauBaordPhDTO::getMvtDate));
            return buildTableauBoard(dailyData);
        } else {

            Map<YearMonth, List<TableauBaordPhDTO>> monthyData = bons.stream()
                    .collect(Collectors.groupingBy(TableauBaordPhDTO::getYearMonth));
            return buildTableauBoard(monthyData);
        }

    }

    @Override
    public JSONObject tableauBoardDatas(BalanceParamsDTO balanceParams) throws JSONException {

        JSONObject json = new JSONObject();
        long tData = System.currentTimeMillis();
        Map<TableauBaordSummary, List<TableauBaordPhDTO>> map = getTableauBoardData(balanceParams);
        LOG.log(Level.INFO, "[PERF] getTableauBoardData (SQL + build Java): {0} ms",
                System.currentTimeMillis() - tData);

        if (map.isEmpty()) {
            json.put("total", 0);
            json.put("data", new JSONArray());

        }
        long tJson = System.currentTimeMillis();
        map.forEach((k, v) -> {
            json.put("total", v.size());
            json.put("data", new JSONArray(v));
            json.put("metaData", new JSONObject(k));

        });
        LOG.log(Level.INFO, "[PERF] Serialisation JSON tableau board: {0} ms", System.currentTimeMillis() - tJson);
        return json;

    }

    @Override
    public List<TvaDTO> statistiqueTva(BalanceParamsDTO balanceParams) {
        if (balanceParams.isByDay()) {
            return this.statistiqueTvaGroupingByDay(balanceParams);
        }
        return this.statistiqueTvaPeriodique(balanceParams);
    }

    private long getFlagedAmount(boolean showAllAmount, BigDecimal flagedAmount) {

        if (showAllAmount) {
            return 0;
        }
        return flagedAmount.longValue();
    }

    private String replacePlaceHolder(String sql, BalanceParamsDTO balanceParams) {
        if (balanceParams.isShowAllAmount()) {
            sql = sql.replace("{excludeStatement}", "");

        } else {
            sql = sql.replace("{excludeStatement}", EXCLUDE_STATEMENT);
        }
        sql = appliquerPerimetreDeVente(sql, balanceParams);
        // Menus par paire du 18/12 : lignes comptees dans le chiffre (sans produits coches : bool_ACCOUNT ; tout
        // compris : toutes)
        sql = sql.replace("{ligneCa}", balanceParams.isSansCoches() ? "d.`bool_ACCOUNT`" : "TRUE");
        return sql;
    }

    /**
     * Pose le perimetre de vente sur toutes les requetes de vente de la balance, en un seul endroit : chacune passe par
     * replacePlaceHolder. Les requetes purement caisse (achats, autres mouvements) n'ont pas de vente a leur cote et
     * gardent leur predicat tel quel - elles n'ont pas de « p » a interroger.
     */
    private String appliquerPerimetreDeVente(String sql, BalanceParamsDTO balanceParams) {
        String emplacementId = balanceParams.getEmplacementId();
        boolean depot = estDepotExtension(emplacementId);
        return PerimetreVenteSql.appliquer(sql, depot, depot && desMouvementsSurCeMagasin(emplacementId));
    }

    /**
     * Vrai s'il existe au moins un mouvement de caisse portant cet emplacement comme magasin.
     *
     * <p>
     * C'est le cas d'un utilisateur rattache au depot, qui encaisse sur place. Quand il ne s'en est jamais produit - la
     * situation courante, ou toutes les ventes du depot viennent de l'officine - la branche correspondante est retiree
     * du perimetre : un OR entre deux tables empeche l'usage de l'index (lg_EMPLACEMENT_ID, createdAt), et l'officine a
     * mesure 6,8 secondes pour un depot sans aucune vente.
     *
     * <p>
     * Le controle est une lecture indexee bornee a une ligne. Rien n'est perdu : si un tel mouvement existe, ne
     * serait-ce qu'un seul et ancien, la branche est conservee.
     */
    private boolean desMouvementsSurCeMagasin(String emplacementId) {
        try {
            return !em.createNativeQuery("SELECT 1 FROM mvttransaction m WHERE m.lg_EMPLACEMENT_ID = ?1 LIMIT 1")
                    .setParameter(1, emplacementId).getResultList().isEmpty();
        } catch (Exception e) {
            // Dans le doute on garde la branche : mieux vaut une requete lente qu'un chiffre incomplet.
            LOG.log(Level.SEVERE, "controle des mouvements du magasin " + emplacementId, e);
            return true;
        }
    }

    /** Vrai si l'emplacement demande est un depot d'extension (t_typedepot = 2), faux pour l'officine. */
    private boolean estDepotExtension(String emplacementId) {
        if (emplacementId == null || emplacementId.isEmpty() || "ALL".equalsIgnoreCase(emplacementId)) {
            return false;
        }
        try {
            Number n = (Number) em
                    .createNativeQuery("SELECT COUNT(1) FROM t_emplacement e WHERE e.lg_EMPLACEMENT_ID = ?1"
                            + " AND e.lg_TYPEDEPOT_ID = '2'")
                    .setParameter(1, emplacementId).getSingleResult();
            return n != null && n.intValue() > 0;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "type de l'emplacement " + emplacementId, e);
            return false;
        }
    }

    /**
     * Retours des tests 3 (diagnostic chez l'officine) : MariaDB executait la sous-requete de detail UNE FOIS PAR VENTE
     * (« split_materialized », 105 634 executions pour une annee, la moitie du temps de la balance). Ce prefixe la fait
     * calculer une seule fois pour la periode, pour cette seule instruction : memes lignes, memes montants, deux fois
     * plus vite. « SET STATEMENT ... FOR » ne change rien a la session ni aux autres requetes.
     */
    private static final String SANS_LATERAL = "SET STATEMENT optimizer_switch='split_materialized=off' FOR ";

    private List<Tuple> fetchPreenregistrements(BalanceParamsDTO balanceParams, String subQueryMvtDate,
            String subQueryGroupBy, String typeMvtCaisse, String typeMvtCaisseGroupBy) {

        String sql = SANS_LATERAL + String.format(BALANCE_SQL_QUERY, subQueryMvtDate, typeMvtCaisse, subQueryGroupBy,
                typeMvtCaisseGroupBy);

        sql = replacePlaceHolder(sql, balanceParams);
        LOG.log(Level.INFO, "sql--- balance vente {0}", sql);
        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            signalerEchec();
            return new ArrayList<>();
        }
    }

    private List<Tuple> fetchRecapPreenregistrements(BalanceParamsDTO balanceParams) {

        String sql = replacePlaceHolder(SANS_LATERAL + RAPPORT_SQL_QUERY, balanceParams);
        LOG.log(Level.INFO, "sql--- RAPPORT_SQL_QUERY vente {0}", sql);
        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private List<TvaDTO> findTvaDatas(BalanceParamsDTO balanceParams) {
        if (balanceParams.isByDay()) {
            return findTvas(balanceParams).stream().map(this::buildPdfByDayTva).collect(Collectors.toList());
        }
        return findTvas(balanceParams).stream().map(this::buildTva).collect(Collectors.toList());
    }

    private List<Tuple> findTvas(BalanceParamsDTO balanceParams) {

        String sql = replacePlaceHolder(TVAS_SQL, balanceParams);
        // Retour support du 18/11 (R8) : « v3/tvas » de 16 jours, 3,3 a 5,6 s a appaul. MariaDB partait des
        // utilisateurs de l'officine et lisait TOUTES leurs ventes avant de filtrer la date. Les ventes sont lues par
        // l'index (statut, date) de la migration V6.2.9, comme le CA par zone : memes lignes, 0,28 s pour 16 jours,
        // jamais plus lent (mesure de 1 jour a 3 ans sur la copie). Un depot d'extension garde la requete d'avant :
        // ses ventes se trouvent par leur magasin, et aucun n'a pu etre mesure.
        sql = sql.replace("{indexDate}",
                estDepotExtension(balanceParams.getEmplacementId()) ? "" : " FORCE INDEX (idx_preenr_statut_date)");
        try {

            if (balanceParams.isVnoOnly()) {
                sql = sql.replace("{tvaVnoOnly}", TVA_VNO_ONLY);
            } else {
                sql = sql.replace("{tvaVnoOnly}", "");
            }
            if (balanceParams.isByDay()) {
                sql = sql.replace("{byDay}", BY_DAY).replace("{groupByDay}", GROUP_BY_DAY);
            } else {
                sql = sql.replace("{byDay}", "").replace("{groupByDay}", "");
            }
            LOG.log(Level.INFO, "sql--- TVAS {0}", sql);
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtEnd()))
                    .setParameter(4, balanceParams.getEmplacementId());
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }

    }

    private TvaDTO buildTva(Tuple tuple) {
        TvaDTO o = new TvaDTO();
        o.setMontantTtc(tuple.get("montantTTC", BigDecimal.class).longValue());
        o.setMontantUg(tuple.get("montantUg", BigDecimal.class).longValue());
        o.setTaux(tuple.get("valeurTva", Integer.class));
        return o;
    }

    private TvaDTO buildPdfByDayTva(Tuple tuple) {
        TvaDTO o = new TvaDTO();
        LocalDate mvDate = LocalDate.parse(tuple.get("mvtDate", String.class));
        o.setMontantTtc(tuple.get("montantTTC", BigDecimal.class).longValue());
        o.setMontantUg(tuple.get("montantUg", BigDecimal.class).longValue());
        o.setTaux(tuple.get("valeurTva", Integer.class));
        o.setLocalOperation(mvDate);
        o.setDateOperation(mvDate.format(DateTimeFormatter.ofPattern(TVA_DATE_PATERN)));
        return o;
    }

    private List<Tuple> autresMouvements(BalanceParamsDTO balanceParams) {

        LOG.log(Level.INFO, "sql--- balance othersTypeMvts {0}", OTHER_MVT_SQL_QUERY);
        try {
            Query query = em.createNativeQuery(OTHER_MVT_SQL_QUERY, Tuple.class)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()))
                    .setParameter(3, balanceParams.getEmplacementId());
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            signalerEchec();
            return new ArrayList<>();
        }
    }

    /** Le montant des bons de livraison de la periode ; null s'il n'y en a aucun (ou si la lecture echoue). */
    private BigDecimal montantBonsLivraison(BalanceParamsDTO balanceParams) {

        LOG.log(Level.INFO, "sql--- bonLivraison {0}", BONS_SQL_QUERY);
        try {
            Query query = em.createNativeQuery(BONS_SQL_QUERY, Tuple.class)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()))
                    .setParameter(3, balanceParams.getEmplacementId());
            Tuple tuple = (Tuple) query.getSingleResult();
            return Objects.nonNull(tuple) ? tuple.get("montant", BigDecimal.class) : null;

        } catch (Exception e) {
            signalerEchec();
            return null;
        }
    }

    private BalanceVenteItemDTO buildFromTuple(Tuple tuple) {
        TypeTransaction typeVente = tuple.get("typeVente", Integer.class) == 0 ? TypeTransaction.VENTE_COMPTANT
                : TypeTransaction.VENTE_CREDIT;
        BigDecimal montantHorsCa0 = tuple.get("montantTTCDetatilToRemove", BigDecimal.class);
        BigDecimal montantAchatDetatilToRemove = tuple.get("montantAchatDetatilToRemove", BigDecimal.class);
        long montantAchatDetatilToRemove2 = Objects.nonNull(montantAchatDetatilToRemove)
                ? montantAchatDetatilToRemove.longValue() : 0;
        BigDecimal montantPaye = tuple.get("montantPaye", BigDecimal.class);
        BigDecimal montantRegle = tuple.get("montantRegle", BigDecimal.class);
        long montantHorsCa = Objects.nonNull(montantHorsCa0) ? montantHorsCa0.longValue() : 0;

        return BalanceVenteItemDTO.builder().typeTransaction(typeVente)
                .typeReglement(tuple.get("typeReglement", String.class))
                .montantAcc(tuple.get("montantAcc", BigDecimal.class))
                .montantAchat(tuple.get("montantAchat", BigDecimal.class))
                .montantTva(tuple.get("montantTva", BigDecimal.class))
                .montantTvaToRemove(montantOuZero(tuple, "montantTvaToRemove"))
                .montantUg(tuple.get("montantUg", BigDecimal.class))
                .montantAchatUg(tuple.get("montantAchatUg", BigDecimal.class))
                .montantTTC(tuple.get("montantTTC", BigDecimal.class))
                .montantNet(tuple.get("montantNet", BigDecimal.class))
                .montantCredit(tuple.get("montantCredit", BigDecimal.class))
                .montantRemise(tuple.get("montantRemise", BigDecimal.class))
                .montantRegle(Objects.nonNull(montantRegle) ? montantRegle.subtract(BigDecimal.valueOf(montantHorsCa))
                        : BigDecimal.ONE)
                .montantPaye(Objects.nonNull(montantPaye) ? montantPaye.subtract(BigDecimal.valueOf(montantHorsCa))
                        : BigDecimal.ONE)
                .montantDiffere(tuple.get("montantDiffere", BigDecimal.class))
                .montantTTCDetatil(tuple.get("montantTTCDetatil", BigDecimal.class))
                .totalVente(tuple.get("totalVente", BigDecimal.class).intValue())
                .montantRemiseDetail(tuple.get("montantRemiseDetail", BigDecimal.class))
                .montantTvaUg(tuple.get("montantTvaUg", BigDecimal.class))
                .montantTTCDetatilToRemove(tuple.get("montantTTCDetatilToRemove", BigDecimal.class))
                .flagedAmount(tuple.get("flagedAmount", BigDecimal.class))
                .montantTTCDetatilReal(tuple.get("montantTTCDetatilReal", BigDecimal.class))
                .montantAchatDetatilToRemove(montantAchatDetatilToRemove2).build();
    }

    private BalanceVenteItemDTO buildPdfDataFromTuple(Tuple tuple) {
        BalanceVenteItemDTO balanceVenteItem = buildFromTuple(tuple);
        balanceVenteItem.setTypeMvtCaisse(tuple.get("typeMvtCaisse", String.class));
        return balanceVenteItem;
    }

    private BalanceVenteItemDTO buildFromTupleOtherMvt(Tuple tuple) {
        Object nombre = tuple.get("nombre");
        return BalanceVenteItemDTO.builder().typeMvtCaisse(tuple.get("typeMvtCaisse", String.class))
                .montantTTC(tuple.get("montantTTC", BigDecimal.class)).montantEspeces(decimal(tuple, "montantEsp"))
                .nombre(nombre instanceof Number ? ((Number) nombre).longValue() : 0L).build();
    }

    /** Colonne numerique d'un tuple en BigDecimal ; zero si elle manque (source fusionnee ancienne) ou est nulle. */
    private static BigDecimal decimal(Tuple tuple, String alias) {
        try {
            Object o = tuple.get(alias);
            return o instanceof BigDecimal ? (BigDecimal) o
                    : o instanceof Number ? new BigDecimal(o.toString()) : BigDecimal.ZERO;
        } catch (IllegalArgumentException e) {
            return BigDecimal.ZERO;
        }
    }

    private static int computePercent(long amount, long totalAmount) {
        if (totalAmount == 0) {
            return 0;
        }
        return (int) Math.round((Double.valueOf(amount) * 100) / Math.abs(totalAmount));
    }

    /**
     * Parts du comptant et du credit dans le net de la balance, en pourcentages entiers. Retour du 15/12 : arrondies
     * une a une, elles pouvaient faire 101 ; quand les deux montants sont positifs, le credit est le complement a 100.
     * Parts signees (journee d'annulations) laissees telles quelles ; total nul : zero.
     */
    static long[] pourcentages(long netComptant, long netCredit) {
        long total = netComptant + netCredit;
        long comptant = computePercent(netComptant, total);
        long credit = computePercent(netCredit, total);
        if (total > 0 && netComptant >= 0 && netCredit >= 0) {
            credit = 100 - comptant;
        }
        return new long[] { comptant, credit };
    }

    private List<BalanceDTO> updatePourcent(List<BalanceDTO> balances) {
        List<BalanceDTO> list = new ArrayList<>();
        long totalMontantNet = 0;
        BalanceDTO balanceVNO = null;
        BalanceDTO balanceVO = null;
        for (BalanceDTO balance : balances) {
            totalMontantNet += balance.getMontantNet();
            if (balance.getTypeVente().equals(Constant.VENTE_COMPTANT)) {
                balanceVNO = balance;
            } else if (balance.getTypeVente().equals(Constant.VENTE_ASSURANCE)) {
                balanceVO = balance;
            }
        }
        if (balanceVNO != null && balanceVO != null) {
            long[] parts = pourcentages(balanceVNO.getMontantNet(), balanceVO.getMontantNet());
            balanceVNO.setPourcentage(parts[0]);
            balanceVO.setPourcentage(parts[1]);
            list.add(balanceVNO);
            list.add(balanceVO);
            return list;
        }
        if (balanceVNO != null) {
            balanceVNO.setPourcentage(computePercent(balanceVNO.getMontantNet(), totalMontantNet));
            list.add(balanceVNO);
        }
        if (balanceVO != null) {
            balanceVO.setPourcentage(computePercent(balanceVO.getMontantNet(), totalMontantNet));
            list.add(balanceVO);
        }
        return list;
    }

    /** Demande du 04/12 : especes d'une ligne de mouvements de caisse (zero si la colonne est absente). */
    static long especesDuMouvement(BalanceVenteItemDTO o) {
        return o == null || o.getMontantEspeces() == null ? 0L : o.getMontantEspeces().longValue();
    }

    private GenericDTO buildBalance(List<BalanceDTO> balances, List<BalanceVenteItemDTO> othersTypeMvts,
            long montantAchat) {
        long montantTTC = 0;
        long montantNet = 0;
        long montantRemise = 0;
        long panierMoyen = 0;
        long montantEsp = 0;
        long montantCheque = 0;
        long montantVirement = 0;
        long montantCB = 0;
        long montantTp = 0;
        long montantDiff = 0;
        int nbreVente = 0;
        long fondCaisse = 0;
        long montantRegDiff = 0;
        long montantMobilePayment = 0;
        long montantPointsFidelite = 0;
        long montantTicketMonnaieUtilise = 0;
        long montantRegleTp = 0;
        long montantEntre = 0;
        long montantSortie = 0;
        long ticketMonnaieConserve = 0;
        long ticketMonnaieRembourse = 0;
        long especesMouvements = 0;
        long especesHorsCa = 0;
        long marge = 0;
        long montantTva = 0;
        double ratioVA = 0.0;
        double rationAV = 0.0;
        for (BalanceDTO balance : balances) {
            montantTTC += balance.getMontantTTC();
            montantNet += balance.getMontantNet();
            montantRemise += balance.getMontantRemise();
            montantEsp += balance.getMontantEsp();
            montantCheque += balance.getMontantCheque();
            montantVirement += balance.getMontantVirement();
            montantCB += balance.getMontantCB();
            montantTp += balance.getMontantTp();
            montantDiff += balance.getMontantDiff();
            nbreVente += balance.getNbreVente();
            montantMobilePayment += balance.getMontantMobilePayment();
            montantPointsFidelite += balance.getMontantPointsFidelite();
            montantTicketMonnaieUtilise += balance.getMontantTicketMonnaieUtilise();
            especesHorsCa += balance.getMontantEspHorsCa();
            marge += balance.getMarge();
            montantTva += balance.getMontantTva();

        }
        long montantHT = montantTTC - montantTva;
        for (BalanceVenteItemDTO o : othersTypeMvts) {
            long amount = o.getMontantTTC().longValue();
            especesMouvements += especesDuMouvement(o);
            switch (o.getTypeMvtCaisse()) {
            case DateConverter.MVT_FOND_CAISSE:
                fondCaisse += amount;
                break;
            case DateConverter.MVT_SORTIE_CAISSE:
                montantSortie += amount;
                break;
            case DateConverter.MVT_ENTREE_CAISSE:
                montantEntre += amount;
                break;
            case DateConverter.MVT_REGLE_DIFF:
                montantRegDiff += amount;
                break;
            case DateConverter.MVT_REGLE_TP:
                montantRegleTp += amount;
                break;
            case rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_CONSERVE:
                ticketMonnaieConserve += amount;
                break;
            case rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_REMBOURSE:
                ticketMonnaieRembourse += amount;
                break;
            default:
                break;
            }
        }
        if (montantAchat > 0) {

            ratioVA = BigDecimal.valueOf(Double.valueOf(montantTTC) / montantAchat).setScale(2, RoundingMode.HALF_UP)
                    .doubleValue();

        }
        if (montantTTC > 0) {
            rationAV = BigDecimal.valueOf(Double.valueOf(montantAchat) / montantTTC).setScale(2, RoundingMode.HALF_UP)
                    .doubleValue();
        }
        if (nbreVente > 0) {
            panierMoyen = montantTTC / nbreVente;

        }
        SummaryDTO summary = new SummaryDTO();
        summary.setFondCaisse(fondCaisse);
        summary.setMarge(marge);
        summary.setMontantAchat(montantAchat);
        summary.setMontantCB(montantCB);
        summary.setMontantCheque(montantCheque);
        summary.setMontantDiff(montantDiff);
        summary.setMontantRegDiff(montantRegDiff);
        summary.setMontantEntre(montantEntre);
        summary.setMontantEsp(montantEsp);
        summary.setMontantEspMouvements(especesMouvements);
        summary.setMontantEspHorsCa(especesHorsCa);
        summary.setTotalEspeces(VentilationBalance.totalEspeces(montantEsp, especesHorsCa, especesMouvements));
        summary.setMontantNet(montantNet);
        summary.setMontantSortie(montantSortie);
        summary.setMontantTicketMonnaieConserve(ticketMonnaieConserve);
        summary.setMontantTicketMonnaieRembourse(ticketMonnaieRembourse);
        summary.setMontantVirement(montantVirement);
        summary.setMontantHT(montantHT);
        summary.setMontantRegleTp(montantRegleTp);
        summary.setMontantRemise(montantRemise);
        summary.setMontantTva(montantTva);
        summary.setNbreVente(nbreVente);
        summary.setMontantTTC(montantTTC);
        summary.setMontantMobilePayment(montantMobilePayment);
        summary.setMontantPointsFidelite(montantPointsFidelite);
        summary.setMontantTicketMonnaieUtilise(montantTicketMonnaieUtilise);
        summary.setPanierMoyen(panierMoyen);
        summary.setRatioVA(ratioVA);
        summary.setRationAV(rationAV);
        summary.setMontantTp(montantTp);
        GenericDTO generic = new GenericDTO();
        generic.setSummary(summary);
        generic.setBalances(balances);
        return generic;

    }

    private Pair<Long, Long> computeFlagedAmount(long montantTTC, long flagedAmount) {
        if (montantTTC >= flagedAmount) {
            montantTTC -= flagedAmount;
            flagedAmount = 0;

        } else {
            montantTTC = 0;
            flagedAmount = flagedAmount - montantTTC;
        }
        return Pair.of(montantTTC, flagedAmount);
    }

    @Override
    public List<TvaDTO> statistiqueTvaPeriodique(BalanceParamsDTO balanceParams) {
        List<TvaDTO> tvas = new ArrayList<>();
        List<TvaDTO> datas = findTvaDatas(balanceParams);
        boolean checkUg = ugDeduites(balanceParams);
        long flagedAmount = flagedAmount(balanceParams);

        for (TvaDTO data : datas) {
            TvaDTO o = new TvaDTO();
            Double valeurTva = 1 + (Double.valueOf(data.getTaux()) / 100);
            long montantTTC = data.getMontantTtc();
            if (data.getTaux() == 0) {
                montantTTC -= montantToRemove(balanceParams);
                if (checkUg) {
                    montantTTC -= data.getMontantUg();
                }
            }
            Pair<Long, Long> compute = computeFlagedAmount(montantTTC, flagedAmount);
            montantTTC = compute.getLeft();
            flagedAmount = compute.getRight();

            long htAmont = (long) Math.ceil(montantTTC / valeurTva);
            long montantTva = montantTTC - htAmont;
            o.setMontantTva(montantTva);
            o.setMontantTtc(montantTTC);
            o.setTaux(data.getTaux());
            o.setMontantHt(htAmont);
            tvas.add(o);
        }

        return tvas;
    }

    @Override
    public JSONObject statistiqueTvaView(BalanceParamsDTO balanceParams) {
        List<TvaDTO> datas = statistiqueTva(balanceParams);
        return FunctionUtils.returnData(datas);

    }

    @Override
    public List<TvaDTO> statistiqueTvaGroupingByDay(BalanceParamsDTO balanceParams) {
        List<TvaDTO> tvas = new ArrayList<>();
        balanceParams.setByDay(true);
        List<TvaDTO> datas = findTvaDatas(balanceParams);
        Set<FlagedAmount> amounts = buildFlagedAmount(flagedAmountByDay(balanceParams));
        LocalDate lastFoundDay = null;
        long flagedAmount = 0;
        boolean checkUg = ugDeduites(balanceParams);
        for (TvaDTO data : datas) {
            String mvtDate = data.getLocalOperation().toString();
            balanceParams.setDtStart(mvtDate);
            balanceParams.setDtEnd(mvtDate);
            TvaDTO o = new TvaDTO();
            Double valeurTva = 1 + (Double.valueOf(data.getTaux()) / 100);
            long montantTTC = data.getMontantTtc();

            if (data.getTaux() == 0) {
                montantTTC -= montantToRemove(balanceParams);
                if (checkUg) {
                    montantTTC -= data.getMontantUg();
                }
            }
            if (!amounts.isEmpty()) {
                if (Objects.isNull(lastFoundDay) || (!data.getLocalOperation().isEqual(lastFoundDay))) {
                    Optional<FlagedAmount> fl = amounts.stream()
                            .filter(e -> e.getMvtDate().isEqual(data.getLocalOperation())).findFirst();
                    if (fl.isPresent()) {
                        FlagedAmount fa = fl.get();
                        lastFoundDay = fa.getMvtDate();
                        flagedAmount = fa.getAmount();
                    }
                }
                Pair<Long, Long> compute = computeFlagedAmount(montantTTC, flagedAmount);
                montantTTC = compute.getLeft();
                flagedAmount = compute.getRight();
            }

            long htAmont = (long) Math.ceil(montantTTC / valeurTva);
            long montantTva = montantTTC - htAmont;
            o.setMontantTva(montantTva);
            o.setMontantTtc(montantTTC);
            o.setTaux(data.getTaux());
            o.setMontantHt(htAmont);
            o.setLocalOperation(data.getLocalOperation());
            o.setDateOperation(data.getDateOperation());
            tvas.add(o);
        }
        tvas.sort(Comparator.comparing(TvaDTO::getLocalOperation));
        return tvas;
    }

    @Override
    public long montantToRemove(BalanceParamsDTO balanceParams) {
        return montantARetirer(montantARetirer(balanceParams));
    }

    /** Le montant a retirer des ventes comptant, a partir des deux sommes lues (0 si la regle ne s'applique pas). */
    private static long montantARetirer(BigDecimal[] sommes) {
        if (sommes == null || sommes[0] == null || sommes[1] == null) {
            return 0;
        }
        return sommes[0].longValue() - sommes[1].longValue();
    }

    /**
     * Les deux sommes du montant a retirer (montant, part signalee) ; null quand la regle ne s'applique pas ou que la
     * lecture echoue, ce qui vaut 0 comme auparavant.
     */
    private BigDecimal[] montantARetirer(BalanceParamsDTO balanceParams) {
        if (isNormalUse() || balanceParams.isShowAllAmount()) {
            return null;
        }

        try {
            // Cette requete ne portait pas de {excludeStatement} et ne passait donc pas par
            // replacePlaceHolder : elle serait restee sur l'ancien perimetre, et le montant a retirer aurait
            // compte les ventes de depot alors que le reste de la balance ne les compte plus.
            Query query = em.createNativeQuery(appliquerPerimetreDeVente(AMOUNT_TO_REMOVE, balanceParams), Tuple.class)
                    .setParameter(4, balanceParams.getEmplacementId()).setParameter(3, DateConverter.DEPOT_EXTENSION)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            Tuple tuple = (Tuple) query.getSingleResult();
            return new BigDecimal[] { tuple.get("montant", BigDecimal.class),
                    tuple.get("montantAcc", BigDecimal.class) };

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            signalerEchec();
            return null;
        }
    }

    private boolean findParam(String key) {
        try {
            TParameters tp = em.find(TParameters.class, key);
            if (tp != null) {
                return Integer.parseInt(tp.getStrVALUE().trim()) == 1;
            }
            return false;
        } catch (NumberFormatException e) {

            return false;
        }
    }

    @Override
    public boolean useLastUpdateStats() {
        return true;

    }

    private boolean checkUg() {

        return this.findParam(Constant.KEY_CHECK_UG);

    }

    /**
     * Unites gratuites (conception validee le 20/12) : la part UG enregistree est retiree si le site a KEY_CHECK_UG = 1
     * et que l'ecran est en position « UG deduites » (par defaut) ; en « UG comptees » (avecUg), le chiffre est
     * complet.
     */
    private boolean ugDeduites(BalanceParamsDTO balanceParams) {
        return !balanceParams.isAvecUg() && checkUg();
    }

    private boolean isNormalUse() {
        return !this.findParam(Constant.KEY_TAKE_INTO_ACCOUNT);

    }

    /**
     * Avoirs fournisseurs de la periode, par jour et par groupe de grossistes, en UNE requete (retour support du 18/11,
     * R8). Avant : une requete par ligne d'achat du tableau de bord, 1 473 pour onze mois, 9 des 14 s de l'ecran sur la
     * copie d'appaul. Memes filtres et meme groupement qu'avant pour un jour donne (GROUP BY groupeId, somme > 0), jour
     * ajoute a la cle. Quand deux groupes sans libelle tombent sur « AUTRES », leurs avoirs s'ajoutent (voir
     * {@link #buildAvoir}) ; chaque avoir ne compte qu'une fois (voir {@link #buildBonAchats}).
     */
    private Map<LocalDate, Map<String, Long>> avoirsFournisseurParJour(LocalDate dtStart, LocalDate dtEnd) {
        Map<LocalDate, List<Tuple>> parJour = new HashMap<>();
        try {
            Query q = em.createNativeQuery(
                    "SELECT DATE(o.dt_UPDATED) AS jour, SUM(o.dl_AMOUNT) as montant,gr.libelle FROM  t_retour_fournisseur o JOIN t_grossiste g ON o.`lg_GROSSISTE_ID`=g.`lg_GROSSISTE_ID` left JOIN groupefournisseur gr ON g.`groupeId`=gr.id WHERE o.dt_UPDATED >= ?1 AND o.dt_UPDATED < DATE_ADD(?2, INTERVAL 1 DAY)  AND o.str_REPONSE_FRS <>'' AND o.str_STATUT='enable' GROUP BY DATE(o.dt_UPDATED), g.`groupeId` HAVING montant >0 ORDER BY jour, g.`groupeId`",
                    Tuple.class).setParameter(1, java.sql.Date.valueOf(dtStart))
                    .setParameter(2, java.sql.Date.valueOf(dtEnd));
            for (Object o : q.getResultList()) {
                Tuple t = (Tuple) o;
                parJour.computeIfAbsent(t.get("jour", java.sql.Date.class).toLocalDate(), k -> new ArrayList<>())
                        .add(t);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        Map<LocalDate, Map<String, Long>> avoirs = new HashMap<>();
        parJour.forEach((jour, lignes) -> avoirs.put(jour, buildAvoir(lignes)));
        return avoirs;
    }

    private List<Tuple> fetchPreenregistrements(BalanceParamsDTO balanceParams) {
        String sqlQ = replacePlaceHolder(TABLEAU_BOARD_SQL, balanceParams);
        LOG.log(Level.INFO, "sql--- tableau vente {0}", sqlQ);
        try {
            Query query = em.createNativeQuery(sqlQ, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            long t0 = System.currentTimeMillis();
            List<Tuple> result = query.getResultList();
            LOG.log(Level.INFO, "[PERF] SQL ventes (TABLEAU_BOARD_SQL): {0} ms - {1} lignes",
                    new Object[] { System.currentTimeMillis() - t0, result.size() });
            return result;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private List<Tuple> fetchBonLivraisons(BalanceParamsDTO balanceParams) {
        LOG.log(Level.INFO, "sql--- tableau vente {0}", TABLEAU_BOARD_SQL_ACHATS);
        try {
            Query query = em.createNativeQuery(TABLEAU_BOARD_SQL_ACHATS, Tuple.class)
                    .setParameter(3, balanceParams.getEmplacementId())
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            long t0 = System.currentTimeMillis();
            List<Tuple> result = query.getResultList();
            LOG.log(Level.INFO, "[PERF] SQL achats (TABLEAU_BOARD_SQL_ACHATS): {0} ms - {1} lignes",
                    new Object[] { System.currentTimeMillis() - t0, result.size() });
            return result;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private Map<String, Long> buildAvoir(List<Tuple> tuple) {
        Map<String, Long> avoisMap = new HashMap<>();

        if (CollectionUtils.isNotEmpty(tuple)) {

            for (Tuple t : tuple) {
                long montant = t.get("montant", Double.class).longValue();
                String libelle = t.get("libelle", String.class);
                // plusieurs groupes sans libelle le meme jour : leurs avoirs s'ajoutent (avant : le dernier
                // l'emportait)
                avoisMap.merge(StringUtils.isNotEmpty(libelle) ? libelle : Constant.AUTRES, montant, Long::sum);
            }
        }
        return avoisMap;
    }

    private List<TableauBaordPhDTO> buildBonAchats(List<Tuple> tuple, Map<LocalDate, Map<String, Long>> avoirsParJour) {
        List<TableauBaordPhDTO> list = new ArrayList<>();

        /*
         * Chaque avoir du jour et du groupe ne compte qu'une fois (retour du 19/11, « double avoir ») : il est retire
         * de ce reste a la premiere ligne d'achat du groupe ce jour-la. Avant, il etait repris sur chaque ligne : deux
         * grossistes du meme groupe livres le meme jour (a appaul, LABOREX-CI 520 jours sur 647) le doublaient.
         */
        Map<LocalDate, Map<String, Long>> restant = new HashMap<>();
        avoirsParJour.forEach((jour, parGroupe) -> restant.put(jour, new HashMap<>(parGroupe)));
        if (CollectionUtils.isNotEmpty(tuple)) {
            for (Tuple t : tuple) {
                TableauBaordPhDTO o = new TableauBaordPhDTO();
                java.sql.Date mvtDate = t.get("mvtDate", java.sql.Date.class);
                o.setVente(false);
                o.setMvtDate(mvtDate.toLocalDate());
                int montant = t.get("montant", BigDecimal.class).intValue();

                String libelleGroupeGrossiste = Objects.nonNull(t.get("libelle", String.class))
                        ? t.get("libelle", String.class) : Constant.AUTRES;
                Long avoir = restant.getOrDefault(o.getMvtDate(), Collections.emptyMap())
                        .remove(libelleGroupeGrossiste);
                int avoir2 = Objects.isNull(avoir) ? 0 : avoir.intValue();
                o.setMontantAvoir(avoir2);
                o.setMontantAchat(montant - avoir2);
                switch (libelleGroupeGrossiste) {

                case Constant.LABOREXCI:

                    o.setMontantAchatOne(montant);

                    break;
                case Constant.DPCI:
                    o.setMontantAchatTwo(montant);

                    break;
                case Constant.COPHARMED:
                    o.setMontantAchatThree(montant);

                    break;
                case Constant.TEDIS:
                    o.setMontantAchatFour(montant);

                    break;
                case Constant.AUTRES:
                    o.setMontantAchatFive(montant);
                    break;
                default:
                    break;
                }
                list.add(o);
            }
        }
        // avoirs d'un jour sans achat de leur groupe : comptes ce jour-la (avant : perdus), achat net = - avoir
        restant.forEach((jour, parGroupe) -> parGroupe.values().forEach(avoir -> {
            if (avoir != null && avoir > 0) {
                TableauBaordPhDTO o = new TableauBaordPhDTO();
                o.setVente(false);
                o.setMvtDate(jour);
                o.setMontantAvoir(avoir.intValue());
                o.setMontantAchat(-avoir.intValue());
                list.add(o);
            }
        }));
        return list;
    }

    private TableauBaordSummary buildBaordSummary(List<TableauBaordPhDTO> datas) {
        TableauBaordSummary summary = new TableauBaordSummary();
        for (TableauBaordPhDTO o : datas) {
            summary.setMontantTTC(o.getMontantTTC() + summary.getMontantTTC());
            summary.setMontantNet(o.getMontantNet() + summary.getMontantNet());
            summary.setMontantRemise(o.getMontantRemise() + summary.getMontantRemise());
            summary.setMontantEsp(o.getMontantEsp() + summary.getMontantEsp());
            summary.setMontantCredit(o.getMontantCredit() + summary.getMontantCredit());
            summary.setNbreVente(o.getNbreVente() + summary.getNbreVente());
            summary.setMontantAchatOne(summary.getMontantAchatOne() + o.getMontantAchatOne());
            summary.setMontantAchatTwo(summary.getMontantAchatTwo() + o.getMontantAchatTwo());
            summary.setMontantAchatThree(summary.getMontantAchatThree() + o.getMontantAchatThree());
            summary.setMontantAchatFour(summary.getMontantAchatFour() + o.getMontantAchatFour());
            summary.setMontantAchatFive(summary.getMontantAchatFive() + o.getMontantAchatFive());
            summary.setMontantAchat(summary.getMontantAchat() + o.getMontantAchat());
            summary.setMontantAvoir(summary.getMontantAvoir() + o.getMontantAvoir());
            summary.setTotalModeReglement(summary.getTotalModeReglement() + o.getTotalModeReglement());
            Long montantNet2 = summary.getMontantNet();
            Long montantAchat2 = summary.getMontantAchat();
            if (montantAchat2.compareTo(0l) > 0) {
                summary.setRatioVA(BigDecimal.valueOf(Double.valueOf(montantNet2) / montantAchat2)
                        .setScale(2, RoundingMode.FLOOR).doubleValue());
            }
            if (montantNet2.compareTo(0l) > 0) {
                summary.setRationAV(BigDecimal.valueOf(Double.valueOf(montantAchat2) / montantNet2)
                        .setScale(2, RoundingMode.FLOOR).doubleValue());
            }
        }
        return summary;
    }

    private Map<TableauBaordSummary, List<TableauBaordPhDTO>> buildTableauBoard(
            Map<? extends TemporalAccessor, List<TableauBaordPhDTO>> data) {
        Map<TableauBaordSummary, List<TableauBaordPhDTO>> map = new HashMap<>();
        DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyyMM");
        DateTimeFormatter formatter2 = DateTimeFormatter.ofPattern("MM/yyyy");
        List<TableauBaordPhDTO> tableauBaords = new ArrayList<>();

        for (Map.Entry<? extends TemporalAccessor, List<TableauBaordPhDTO>> entry : data.entrySet()) {
            TableauBaordPhDTO baordPh = new TableauBaordPhDTO();

            if (entry.getKey() instanceof LocalDate) {
                LocalDate perode = (LocalDate) entry.getKey();
                baordPh.setMvtDate(perode);

            } else {
                YearMonth perode = (YearMonth) entry.getKey();
                baordPh.setMvtDate(perode.atEndOfMonth());
                baordPh.setMvtDateInt(Integer.valueOf(perode.format(formatter)));
                baordPh.setDateOperation(baordPh.getMvtDate().format(formatter2));

            }
            List<TableauBaordPhDTO> value = entry.getValue();
            for (TableauBaordPhDTO o : value) {
                baordPh.setMontantTTC(o.getMontantTTC() + baordPh.getMontantTTC());
                baordPh.setMontantNet(o.getMontantNet() + baordPh.getMontantNet());
                baordPh.setMontantRemise(o.getMontantRemise() + baordPh.getMontantRemise());
                baordPh.setMontantEsp(o.getMontantEsp() + baordPh.getMontantEsp());
                baordPh.setMontantCredit(o.getMontantCredit() + baordPh.getMontantCredit());
                baordPh.setNbreVente(o.getNbreVente() + baordPh.getNbreVente());
                baordPh.setMontantAchatOne(baordPh.getMontantAchatOne() + o.getMontantAchatOne());
                baordPh.setMontantAchatTwo(baordPh.getMontantAchatTwo() + o.getMontantAchatTwo());
                baordPh.setMontantAchatThree(baordPh.getMontantAchatThree() + o.getMontantAchatThree());
                baordPh.setMontantAchatFour(baordPh.getMontantAchatFour() + o.getMontantAchatFour());
                baordPh.setMontantAchatFive(baordPh.getMontantAchatFive() + o.getMontantAchatFive());
                baordPh.setMontantAchat(baordPh.getMontantAchat() + o.getMontantAchat());
                baordPh.setMontantAvoir(baordPh.getMontantAvoir() + o.getMontantAvoir());
                baordPh.setTotalModeReglement(o.getTotalModeReglement() + baordPh.getTotalModeReglement());
            }
            Integer montantNet2 = baordPh.getMontantNet();
            Integer montantAchat2 = baordPh.getMontantAchat();
            if (montantAchat2.compareTo(0) > 0) {
                baordPh.setRatioVA(BigDecimal.valueOf(Double.valueOf(montantNet2) / montantAchat2)
                        .setScale(2, RoundingMode.FLOOR).doubleValue());
            }
            if (montantNet2.compareTo(0) > 0) {
                baordPh.setRationAV(BigDecimal.valueOf(Double.valueOf(montantAchat2) / montantNet2)
                        .setScale(2, RoundingMode.FLOOR).doubleValue());
            }

            tableauBaords.add(baordPh);
        }
        tableauBaords.sort(comparator);
        map.put(buildBaordSummary(tableauBaords), tableauBaords);
        return map;
    }

    private List<TableauBaordPhDTO> buildVente(List<Tuple> tuple, BalanceParamsDTO balanceParams) {
        List<TableauBaordPhDTO> list = new ArrayList<>();
        boolean checkUg = ugDeduites(balanceParams);
        if (CollectionUtils.isNotEmpty(tuple)) {
            // Une seule requete groupee par jour, puis lookup en memoire (evite le N+1 par jour)
            Map<String, List<VenteReglementReportDTO>> reglementsByDay = fetchByModeReglementsGroupByDay(balanceParams);
            for (Tuple t : tuple) {
                TableauBaordPhDTO o = new TableauBaordPhDTO();

                int flagedAmountModeReglement = 0;
                int montantNonCaModeReglement = 0;
                int montantAttentu = 0;
                o.setVente(true);
                String mvtDay = t.get("mvtDate", String.class);
                o.setMvtDate(LocalDate.parse(mvtDay));
                int montantTTC = t.get("montantTTCDetatil", BigDecimal.class).intValue();
                int montantNet = t.get("montantNet", BigDecimal.class).intValue();
                int montantRemise = t.get("montantRemise", BigDecimal.class).intValue();
                int montantCredit = t.get("montantCredit", BigDecimal.class).intValue();
                int montantDiffere = t.get("montantDiffere", BigDecimal.class).intValue();

                int totalVente = t.get("totalVente", BigDecimal.class).intValue();
                int montantUg = checkUg ? t.get("montantUg", BigDecimal.class).intValue() : 0;
                o.setMontantRemise(montantRemise);
                o.setMontantCredit(montantCredit + montantDiffere);
                o.setNbreVente(totalVente);
                List<VenteReglementReportDTO> reglementReports = reglementsByDay.getOrDefault(mvtDay,
                        Collections.emptyList());

                for (VenteReglementReportDTO reglementReport : reglementReports) {
                    // montantRegle += reglementReport.getMontant();
                    flagedAmountModeReglement += reglementReport.getFlagedAmount();
                    montantNonCaModeReglement += balanceParams.isSansCoches() ? reglementReport.getAmountNonCa() : 0;
                    montantAttentu += reglementReport.getMontantAttentu();

                }
                // Menus par paire du 18/12 : le hors CA du net est celui des lignes de la vente (prix moins remise des
                // lignes non comptees, tous types de vente, carnet compris ; 0 en « tout compris »), et non plus la
                // part comptant des reglements ; le TTC des lignes comptees ne le retire plus une seconde fois.
                BigDecimal horsCaNet = t.get("montantHorsCaNet", BigDecimal.class);
                int montantHorsCaNet = horsCaNet == null ? 0 : horsCaNet.intValue();
                calculerJourTableau(o, montantTTC, montantNet, montantUg, montantHorsCaNet, flagedAmountModeReglement,
                        montantNonCaModeReglement, montantAttentu);
                list.add(o);
            }

            return list;
        }
        return list;
    }

    /**
     * Les montants d'un jour du tableau de bord (menus par paire du 18/12), a partir des sommes lues : TTC des lignes
     * comptees, net des ventes (toutes lignes), UG, hors CA net des lignes non comptees (0 en « tout compris »), part
     * signalee, part comptant hors CA des reglements (0 en « tout compris ») et montant attendu des reglements.
     */
    static void calculerJourTableau(TableauBaordPhDTO o, int montantTTC, int montantNet, int montantUg,
            int montantHorsCaNet, int flaged, int nonCaReglements, int montantAttendu) {
        o.setTotalModeReglement((montantAttendu - montantUg) - flaged - nonCaReglements);
        o.setMontantEsp(o.getTotalModeReglement());
        o.setMontantTTC((montantTTC - montantUg) - flaged);
        o.setMontantNet((montantNet - montantUg) - flaged - montantHorsCaNet);
    }

    private long flagedAmount(BalanceParamsDTO balanceParams) {

        try {
            Query query = em.createNativeQuery(FLAGED_AMOUNT, Tuple.class)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            Tuple tuple = (Tuple) query.getSingleResult();
            return tuple.get("montantAcc", BigDecimal.class).longValue();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public JSONObject etatLastThreeYears() {
        EtatAnnuelWrapperDTO annuelWrapper = new EtatAnnuelWrapperDTO();
        LocalDate now = LocalDate.now();
        Map<Integer, List<EtatAnnuelDTO>> map = buildLastThreeYears().stream()
                .collect(Collectors.groupingBy(EtatAnnuelDTO::getAnnee));
        map.forEach((annee, value) -> {
            EtatAnnuelDTO annuel = new EtatAnnuelDTO();
            annuel.setAnnee(annee);
            value.forEach(e -> {
                annuel.setJanvier(annuel.getJanvier() + e.getJanvier());
                annuel.setFevrier(annuel.getFevrier() + e.getFevrier());
                annuel.setMars(annuel.getMars() + e.getMars());
                annuel.setAvril(annuel.getAvril() + e.getAvril());
                annuel.setMai(annuel.getMai() + e.getMai());
                annuel.setJuin(annuel.getJuin() + e.getJuin());
                annuel.setJuillet(annuel.getJuillet() + e.getJuillet());
                annuel.setAout(annuel.getAout() + e.getAout());
                annuel.setSeptembre(annuel.getSeptembre() + e.getSeptembre());
                annuel.setOctobre(annuel.getOctobre() + e.getOctobre());
                annuel.setNovembre(annuel.getNovembre() + e.getNovembre());
                annuel.setDecembre(annuel.getDecembre() + e.getDecembre());
            });
            if (annee == now.getYear()) {
                annuelWrapper.setCurrentYear(annuel);
            } else if (annee == now.minusYears(1).getYear()) {
                annuelWrapper.setYearMinusOne(annuel);
            } else if (annee == now.minusYears(2).getYear()) {
                annuelWrapper.setYearMinusTwo(annuel);
            }
        });
        return new JSONObject(annuelWrapper);
    }

    private final class FlagedAmount {

        private final LocalDate mvtDate;
        private final int amount;

        @Override
        public int hashCode() {
            int hash = 3;
            hash = 37 * hash + Objects.hashCode(this.mvtDate);
            return hash;
        }

        @Override
        public boolean equals(Object obj) {
            if (this == obj) {
                return true;
            }
            if (obj == null) {
                return false;
            }
            if (getClass() != obj.getClass()) {
                return false;
            }
            final FlagedAmount other = (FlagedAmount) obj;
            return Objects.equals(this.mvtDate, other.mvtDate);
        }

        public FlagedAmount(LocalDate mvtDate, int amount) {
            this.mvtDate = mvtDate;
            this.amount = amount;
        }

        public LocalDate getMvtDate() {
            return mvtDate;
        }

        public int getAmount() {
            return amount;
        }

    }

    private List<Tuple> flagedAmountByDay(BalanceParamsDTO balanceParams) {

        try {
            Query query = em.createNativeQuery(FLAGED_AMOUNT_GROUP_BY_DAY, Tuple.class)
                    .setParameter(1, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(2, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private Set<FlagedAmount> buildFlagedAmount(List<Tuple> ts) {
        return ts.stream().map(t -> new FlagedAmount(LocalDate.parse(t.get("mvtDate", String.class)),
                t.get("montantAcc", BigDecimal.class).intValue())).collect(Collectors.toSet());
    }

    @Override
    public List<BalanceDTO> recapBalance(BalanceParamsDTO balanceParams) {

        List<BalanceDTO> balances = new ArrayList<>();
        List<BalanceVenteItemDTO> dataVentes;

        dataVentes = fetchRecapPreenregistrements(balanceParams).stream().map(this::buildPdfDataFromTuple)
                .collect(Collectors.toList());

        Map<TypeTransaction, List<BalanceVenteItemDTO>> groupByTypeVente = dataVentes.stream()
                .collect(Collectors.groupingBy(BalanceVenteItemDTO::getTypeTransaction));
        Map<String, List<VenteReglementReportDTO>> venteRegelementMap = fetchByModeReglements(balanceParams).stream()
                .map(this::buildVenteReglementReportDTO)
                .collect(Collectors.groupingBy(VenteReglementReportDTO::getTypeVente));
        if (groupByTypeVente.containsKey(TypeTransaction.VENTE_COMPTANT)) {
            boolean checkUg = ugDeduites(balanceParams) && !balanceParams.isShowAllAmount();
            List<BalanceVenteItemDTO> vnoData = groupByTypeVente.remove(TypeTransaction.VENTE_COMPTANT);
            BalanceDTO balanceVno = buildVenteBalance(vnoData, checkUg, balanceParams.isShowAllAmount(),
                    venteRegelementMap.remove("1"), balanceParams.isSansCoches());
            balanceVno.setTypeVente(Constant.VENTE_COMPTANT);
            balanceVno.setTypeTransaction(TypeTransaction.VENTE_COMPTANT);
            balanceVno.setBalanceId(balanceVno.getTypeVente());
            balanceVno.setMontantTTC((balanceVno.getMontantTTC() - this.montantToRemove(balanceParams)));
            balances.add(balanceVno);
        }
        if (groupByTypeVente.containsKey(TypeTransaction.VENTE_CREDIT)) {

            List<BalanceVenteItemDTO> vnoData = groupByTypeVente.remove(TypeTransaction.VENTE_CREDIT);
            BalanceDTO balanceVo = buildVenteBalance(vnoData, false, balanceParams.isShowAllAmount(),
                    venteRegelementMap.values().stream().flatMap(v -> v.stream()).collect(Collectors.toList()),
                    balanceParams.isSansCoches());
            balanceVo.setTypeVente(Constant.VENTE_ASSURANCE);
            balanceVo.setTypeTransaction(TypeTransaction.VENTE_CREDIT);
            balanceVo.setBalanceId(balanceVo.getTypeVente());
            balances.add(balanceVo);

        }
        return updatePourcent(balances);
    }

    private List<Tuple> etatLastThreeYearsQuery() {
        LocalDate now = LocalDate.now();
        try {

            // Etat de l'officine (emplacement « 1 » en dur) : les ventes jouees dans un depot en sont retirees,
            // comme partout ailleurs dans la balance.
            Query query = em
                    .createNativeQuery(appliquerPerimetreDeVente(STAT_LAST_THREE_YEARS,
                            BalanceParamsDTO.builder().emplacementId("1").build()), Tuple.class)
                    .setParameter(1, DateConverter.DEPOT_EXTENSION).setParameter(2, now.minusYears(2).getYear())
                    .setParameter(3, now.getYear()).setParameter(4, "1");
            return (List<Tuple>) query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }

    }

    private EtatAnnuelDTO buildLastThreeYear(Tuple tuple) {
        EtatAnnuelDTO annuel = new EtatAnnuelDTO();
        annuel.setAnnee(tuple.get("annee", Integer.class));
        int mois = tuple.get("mois", Integer.class);

        long montantTtc = tuple.get("montantTTC", BigDecimal.class).longValue();
        switch (mois) {
        case 1:
            annuel.setJanvier(montantTtc);
            break;
        case 2:
            annuel.setFevrier(montantTtc);
            break;
        case 3:
            annuel.setMars(montantTtc);
            break;
        case 4:
            annuel.setAvril(montantTtc);
            break;
        case 5:
            annuel.setMai(montantTtc);
            break;
        case 6:
            annuel.setJuin(montantTtc);
            break;
        case 7:
            annuel.setJuillet(montantTtc);
            break;
        case 8:
            annuel.setAout(montantTtc);
            break;
        case 9:
            annuel.setSeptembre(montantTtc);
            break;
        case 10:
            annuel.setOctobre(montantTtc);
            break;
        case 11:
            annuel.setNovembre(montantTtc);
            break;
        case 12:
            annuel.setDecembre(montantTtc);
            break;
        default:
            break;
        }
        return annuel;

    }

    private List<EtatAnnuelDTO> buildLastThreeYears() {
        return etatLastThreeYearsQuery().stream().map(this::buildLastThreeYear).collect(Collectors.toList());

    }

    private List<Tuple> fetchByModeReglements(BalanceParamsDTO balanceParams) {
        String sql = replacePlaceHolder(TYPE_REGELEMENT_QUERY, balanceParams);
        LOG.log(Level.INFO, "sql--- balance vente mode reglement {0}", sql);
        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            return (List<Tuple>) query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            signalerEchec();
            return new ArrayList<>();
        }
    }

    private Map<String, List<VenteReglementReportDTO>> fetchByModeReglementsGroupByDay(BalanceParamsDTO balanceParams) {
        String sql = replacePlaceHolder(TYPE_REGELEMENT_QUERY_BY_DAY, balanceParams);
        LOG.log(Level.INFO, "sql--- balance vente mode reglement (group by day) {0}", sql);
        Map<String, List<VenteReglementReportDTO>> map = new HashMap<>();
        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, Constant.DEPOT_EXTENSION)
                    .setParameter(2, balanceParams.getEmplacementId())
                    .setParameter(3, java.sql.Date.valueOf(balanceParams.getDtStart()))
                    .setParameter(4, java.sql.Date.valueOf(balanceParams.getDtEnd()));
            List<Tuple> rows = query.getResultList();
            for (Tuple t : rows) {
                String day = t.get("mvtDate", String.class);
                map.computeIfAbsent(day, k -> new ArrayList<>()).add(buildVenteReglementReportDTO(t));
            }
            return map;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return map;
        }
    }

    private VenteReglementReportDTO buildVenteReglementReportDTO(Tuple tuple) {
        VenteReglementReportDTO venteReglement = new VenteReglementReportDTO();
        venteReglement.setTypeVente(tuple.get("typeVente", String.class));
        venteReglement.setTypeReglement(tuple.get("typeReglement", String.class));
        venteReglement.setMontant(tuple.get("montant", BigDecimal.class).longValue());
        venteReglement.setMontantAttentu(tuple.get("montant_attendu", BigDecimal.class).longValue());
        venteReglement.setLibelle(tuple.get("libelle", String.class));
        venteReglement.setFlagedAmount(tuple.get("flaged_amount", BigDecimal.class).longValue());
        venteReglement.setUgNetAmount(tuple.get("ug_amount_net", BigDecimal.class).longValue());
        venteReglement.setUgTtcAmount(tuple.get("ug_amount", BigDecimal.class).longValue());
        venteReglement.setAmountNonCa(tuple.get("amount_non_ca", BigDecimal.class).longValue());
        Object ventes = tuple.get("ventes");
        venteReglement.setVentes(ventes instanceof Number ? ((Number) ventes).longValue() : 0L);
        return venteReglement;
    }

    /**
     * Totaux d'un type de vente : les montants, la marge, et la ventilation par mode de reglement.
     *
     * <p>
     * DEFAUT PRE-EXISTANT CORRIGE ICI (constate en mesurant la balance du depot le 16/09, signale alors, corrige
     * aujourd'hui). Deux valeurs nulles faisaient tomber la methode en NullPointerException, et avec elle tout l'ecran
     * de balance :
     * <ol>
     * <li>{@code reglementReports} vaut NULL quand aucune vente de ce type n'a de ligne dans {@code vente_reglement} -
     * ce qui arrive des qu'une vente est cloturee sans reglement enregistre, cas rare mais reel. L'appelant passe le
     * resultat d'un {@code Map.remove()}, qui rend null pour une cle absente ;</li>
     * <li>{@code getTypeReglement()} peut etre null sur une ligne de reglement sans mode, et un {@code switch} sur une
     * chaine nulle leve la meme exception.</li>
     * </ol>
     * Dans les deux cas la bonne reponse n'est pas de tomber : une vente sans reglement enregistre compte dans le
     * chiffre d'affaires, elle ne compte simplement dans aucun mode de reglement. C'est ce que fait le code ci-dessous,
     * et le total des modes est alors inferieur au net - ce qui est l'information exacte.
     */
    BalanceDTO buildVenteBalance(List<BalanceVenteItemDTO> values, boolean checkUg, boolean showAllAmount,
            List<VenteReglementReportDTO> reglementReports) {
        return buildVenteBalance(values, checkUg, showAllAmount, reglementReports, true);
    }

    /**
     * Menus par paire du 18/12 : sansCoches = false donne le chiffre « tout compris ». Les lignes cochees hors chiffre
     * d'affaires (bool_ACCOUNT = 0) restent alors dans le brut TTC, dans les achats (donc la marge) et dans les
     * montants par mode ; rien d'autre ne change. Les especes hors CA ne sont plus mises a part (elles sont deja dans
     * les especes), sinon le total especes les compterait deux fois.
     */
    BalanceDTO buildVenteBalance(List<BalanceVenteItemDTO> values, boolean checkUg, boolean showAllAmount,
            List<VenteReglementReportDTO> reglementReports, boolean sansCoches) {
        long montantTTC = 0;
        long montantNet = 0;
        long montantEsp = 0;
        long montantCheque = 0;
        long montantVirement = 0;
        long montantCB = 0;
        long montantTva = 0;
        long marge = 0;
        long montantAchat = 0;
        long montantRemise = 0;
        long montantDiff = 0;
        long nbreVente = 0;
        long panierMoyen = 0;
        long montantCredit = 0;
        long montantRegle = 0;
        long montantTTCReel = 0;
        long montantNetReel = 0;
        long montantOrange = 0;
        long montantMoov = 0;
        long montantMtn = 0;
        long montantWave = 0;
        long montantDjamo = 0;
        // Modes mobile money crees par l'officine (sans colonne propre) : comptes dans le total mobile.
        long montantAutresMobile = 0;
        long montantPointsFidelite = 0;
        long montantTicketMonnaieUtilise = 0;
        // Retour du 05/12 : especes des produits hors chiffre d'affaires (dans le tiroir, hors CA)
        long montantEspHorsCa = 0;

        long totalModeReglement = 0;

        for (BalanceVenteItemDTO balanceVenteItem : values) {
            long montantRegle1 = balanceVenteItem.getMontantRegle().longValue()
                    + (sansCoches ? 0 : horsCa(balanceVenteItem));

            montantTTC += (showAllAmount || !sansCoches) ? balanceVenteItem.getMontantTTCDetatilReal().longValue()
                    : balanceVenteItem.getMontantTTCDetatil().longValue();
            montantTTCReel += sansCoches ? balanceVenteItem.getMontantTTCDetatil().longValue()
                    : balanceVenteItem.getMontantTTCDetatilReal().longValue();
            long montantUg = checkUg ? balanceVenteItem.getMontantUg().longValue() : 0;
            montantTTC -= montantUg;
            montantTTC -= getFlagedAmount(showAllAmount, balanceVenteItem.getFlagedAmount());
            // menus par paire du 18/12 (contre-verification Codex, A2) : en « sans produits coches », la TVA (donc le
            // HT
            // et la marge) est celle des seules lignes comptees, comme le TTC et les achats ; avant, elle gardait celle
            // des lignes cochees.
            montantTva += balanceVenteItem.getMontantTva().longValue()
                    - (sansCoches ? balanceVenteItem.getMontantTvaToRemove() : 0);
            montantAchat += balanceVenteItem.getMontantAchat().longValue()
                    - (sansCoches ? balanceVenteItem.getMontantAchatDetatilToRemove() : 0);
            montantRemise += balanceVenteItem.getMontantRemiseDetail().longValue();
            montantDiff += balanceVenteItem.getMontantDiffere().longValue();
            nbreVente += balanceVenteItem.getTotalVente();
            montantCredit += balanceVenteItem.getMontantCredit().longValue();
            montantRegle += montantRegle1;
            // montantPaye += montantPaye1;

        }
        // Liste nulle : aucune vente de ce type n'a de ligne de reglement. On ne ventile rien, on ne tombe pas.
        for (VenteReglementReportDTO reglementReport : reglementReports == null
                ? java.util.Collections.<VenteReglementReportDTO> emptyList() : reglementReports) {
            long ugNetAmount = checkUg ? reglementReport.getUgNetAmount() : 0;
            // long amount = ((reglementReport.getMontant() - reglementReport.getFlagedAmount()) - ugNetAmount)
            // - reglementReport.getAmountNonCa();
            long amountNonCa = sansCoches ? reglementReport.getAmountNonCa() : 0;
            long amount = ((reglementReport.getMontantAttentu() - reglementReport.getFlagedAmount()) - ugNetAmount)
                    - amountNonCa;
            totalModeReglement += amount;
            // Mode absent : le montant compte dans le total encaisse, mais dans aucune colonne de mode -
            // un switch sur une chaine nulle levait une NullPointerException.
            String modeReglement = StringUtils.defaultString(reglementReport.getTypeReglement());
            switch (modeReglement) {

            case Constant.MODE_ESP:
                montantEsp += amount;
                montantEspHorsCa += amountNonCa;
                break;
            case Constant.MODE_CHEQUE:
                montantCheque += amount;
                break;
            case Constant.MODE_CB:
                montantCB += amount;

                break;
            case Constant.MODE_VIREMENT:
                montantVirement += amount;
                break;
            case Constant.MODE_MOOV:
                montantMoov += amount;

                break;
            case Constant.TYPE_REGLEMENT_ORANGE:
                montantOrange += amount;

                break;
            case Constant.MODE_MTN:
                montantMtn += amount;

                break;
            case Constant.MODE_WAVE:
                montantWave += amount;

                break;

            case Constant.MODE_DJAMO:
                montantDjamo += amount;

                break;
            default:
                if (util.MobileMoney.est(modeReglement)) {
                    montantAutresMobile += amount;
                } else if (FideliteService.TYPE_REGLEMENT.equals(modeReglement)) {
                    montantPointsFidelite += amount;
                } else if (rest.service.ticketmonnaie.TicketMonnaieRegles.MODE_REGLEMENT.equals(modeReglement)) {
                    montantTicketMonnaieUtilise += amount;
                }
                break;

            }
        }

        BalanceDTO balance = new BalanceDTO();

        if (nbreVente > 0) {
            panierMoyen = montantTTC / nbreVente;
            balance.setNbreVente(nbreVente);
        }
        montantNet += (montantTTC - montantRemise);
        montantNetReel += (montantTTCReel - montantRemise);
        marge += (montantNetReel - montantTva) - montantAchat;

        balance.setMarge(marge);
        balance.setMontantPaye(montantRegle);// modiffie pour que toutes les valeurs sur tous les menus soient conforme
        balance.setMontantDiff(montantDiff);
        balance.setPanierMoyen(panierMoyen);
        balance.setMontantCB(montantCB);
        balance.setMontantCheque(montantCheque);
        balance.setMontantEsp(montantEsp);
        balance.setMontantTTC(montantTTC);
        balance.setMontantNet(montantNet);
        balance.setMontantRemise(montantRemise);
        balance.setMontantAchat(montantAchat);
        balance.setMontantVirement(montantVirement);
        balance.setMontantTva(montantTva);
        balance.setMontantTp(montantCredit);
        balance.setMontantRegle(montantRegle);
        balance.setMontantMoov(montantMoov);
        balance.setMontantWave(montantWave);
        balance.setMontantDjamo(montantDjamo);
        balance.setMontantOrange(montantOrange);
        balance.setMontantMtn(montantMtn);
        balance.setMontantPointsFidelite(montantPointsFidelite);
        balance.setMontantTicketMonnaieUtilise(montantTicketMonnaieUtilise);
        balance.setMontantEspHorsCa(montantEspHorsCa);
        balance.setMontantMobilePayment(balance.getMontantOrange() + balance.getMontantMoov() + balance.getMontantMtn()
                + balance.getMontantWave() + balance.getMontantDjamo() + montantAutresMobile);
        balance.setTotalModeReglement(totalModeReglement);
        return balance;
    }

    /** Montant brut des lignes cochees hors chiffre d'affaires de l'agregat (0 si absent). */
    /** Colonne facultative d'un resultat (absente des requetes qui ne la calculent pas) : 0 si absente ou nulle. */
    static long montantOuZero(Tuple tuple, String alias) {
        for (javax.persistence.TupleElement<?> e : tuple.getElements()) {
            if (alias.equals(e.getAlias())) {
                Object v = tuple.get(alias);
                return v instanceof Number ? ((Number) v).longValue() : 0;
            }
        }
        return 0;
    }

    private static long horsCa(BalanceVenteItemDTO item) {
        return item.getMontantTTCDetatilToRemove() == null ? 0 : item.getMontantTTCDetatilToRemove().longValue();
    }

    /* depot */
    @Override
    public JSONObject getBalanceForAllDepots(BalanceParamsDTO balanceParams) {
        SummaryDTO finalSummary = new SummaryDTO();
        Map<String, BalanceDTO> aggregatedBalancesMap = new HashMap<>();

        try {
            JSONObject depotsJson = magasinService.findAllDepots("", Constant.FINDALLDEPOT);
            JSONArray depotsArray = depotsJson.getJSONArray("data");

            for (int i = 0; i < depotsArray.length(); i++) {
                JSONObject depotObj = depotsArray.getJSONObject(i);
                String depotId = depotObj.getString("lgEMPLACEMENTID");

                BalanceParamsDTO depotParams = BalanceParamsDTO.builder().dtStart(balanceParams.getDtStart())
                        .dtEnd(balanceParams.getDtEnd()).emplacementId(depotId).build();

                GenericDTO depotData = this.getBalanceVenteCaisseData(depotParams);

                aggregateSummary(finalSummary, depotData.getSummary());

                for (BalanceDTO balance : depotData.getBalances()) {
                    BalanceDTO aggregatedBalance = aggregatedBalancesMap.computeIfAbsent(balance.getBalanceId(), k -> {
                        BalanceDTO newDto = new BalanceDTO();
                        newDto.setBalanceId(k);
                        newDto.setTypeVente(balance.getTypeVente());
                        return newDto;
                    });
                    aggregateBalance(aggregatedBalance, balance);
                }
            }
        } catch (JSONException e) {
            LOG.log(java.util.logging.Level.SEVERE, "Erreur lors de la récupération ou du parsing des dépôts", e);
            return FunctionUtils.returnData(new ArrayList<>(), 0, new SummaryDTO());
        }

        completerRatios(finalSummary);
        List<BalanceDTO> finalBalances = new ArrayList<>(aggregatedBalancesMap.values());
        updatePourcent(finalBalances);

        return FunctionUtils.returnData(finalBalances, finalBalances.size(), finalSummary);
    }

    /*
     * Retour du 20/12 (Balance Depot, « Tous les depots ») : chaque case du resume est le cumul des depots. Avant,
     * treize cases visibles du « Resume global detaille » restaient a 0 (differe, differe regle, HT, TVA, remise,
     * panier moyen, ratios, reglements TP, virement, fonds de caisse, entrees, sorties).
     */
    private void aggregateSummary(SummaryDTO total, SummaryDTO current) {
        total.setMontantTTC(total.getMontantTTC() + current.getMontantTTC());
        total.setMontantNet(total.getMontantNet() + current.getMontantNet());
        total.setMontantRemise(total.getMontantRemise() + current.getMontantRemise());
        total.setMontantHT(total.getMontantHT() + current.getMontantHT());
        total.setMontantTva(total.getMontantTva() + current.getMontantTva());
        total.setMarge(total.getMarge() + current.getMarge());
        total.setNbreVente(total.getNbreVente() + current.getNbreVente());
        total.setMontantAchat(total.getMontantAchat() + current.getMontantAchat());
        total.setMontantEsp(total.getMontantEsp() + current.getMontantEsp());
        total.setMontantCheque(total.getMontantCheque() + current.getMontantCheque());
        total.setMontantCB(total.getMontantCB() + current.getMontantCB());
        total.setMontantVirement(total.getMontantVirement() + current.getMontantVirement());
        total.setMontantMobilePayment(total.getMontantMobilePayment() + current.getMontantMobilePayment());
        total.setMontantPointsFidelite(total.getMontantPointsFidelite() + current.getMontantPointsFidelite());
        total.setMontantTicketMonnaieUtilise(
                total.getMontantTicketMonnaieUtilise() + current.getMontantTicketMonnaieUtilise());
        total.setMontantTicketMonnaieConserve(
                total.getMontantTicketMonnaieConserve() + current.getMontantTicketMonnaieConserve());
        total.setMontantTicketMonnaieRembourse(
                total.getMontantTicketMonnaieRembourse() + current.getMontantTicketMonnaieRembourse());
        total.setMontantTp(total.getMontantTp() + current.getMontantTp());
        total.setMontantRegleTp(total.getMontantRegleTp() + current.getMontantRegleTp());
        total.setMontantDiff(total.getMontantDiff() + current.getMontantDiff());
        total.setMontantRegDiff(total.getMontantRegDiff() + current.getMontantRegDiff());
        total.setFondCaisse(total.getFondCaisse() + current.getFondCaisse());
        total.setMontantEntre(total.getMontantEntre() + current.getMontantEntre());
        total.setMontantSortie(total.getMontantSortie() + current.getMontantSortie());
        total.setMontantEspMouvements(total.getMontantEspMouvements() + current.getMontantEspMouvements());
        total.setMontantEspHorsCa(total.getMontantEspHorsCa() + current.getMontantEspHorsCa());
        total.setTotalEspeces(total.getTotalEspeces() + current.getTotalEspeces());
    }

    /** Panier moyen et ratios du cumul : memes regles que la balance d'un depot, sur les montants cumules. */
    private static void completerRatios(SummaryDTO total) {
        long ttc = total.getMontantTTC();
        long achat = total.getMontantAchat();
        total.setPanierMoyen(total.getNbreVente() > 0 ? ttc / total.getNbreVente() : 0);
        total.setRatioVA(achat > 0
                ? BigDecimal.valueOf(Double.valueOf(ttc) / achat).setScale(2, RoundingMode.HALF_UP).doubleValue()
                : 0.0);
        total.setRationAV(ttc > 0
                ? BigDecimal.valueOf(Double.valueOf(achat) / ttc).setScale(2, RoundingMode.HALF_UP).doubleValue()
                : 0.0);
    }

    private void aggregateBalance(BalanceDTO total, BalanceDTO current) {
        total.setMontantTTC(total.getMontantTTC() + current.getMontantTTC());
        total.setMontantNet(total.getMontantNet() + current.getMontantNet());
        total.setMarge(total.getMarge() + current.getMarge());
        total.setNbreVente(total.getNbreVente() + current.getNbreVente());
        total.setMontantPaye(total.getMontantPaye() + current.getMontantPaye());
        // CORRECTION: Ajout des champs manquants à l'agrégation
        total.setMontantEsp(total.getMontantEsp() + current.getMontantEsp());
        total.setMontantTp(total.getMontantTp() + current.getMontantTp());
    }

    @Override
    public byte[] generateBalanceReport(BalanceParamsDTO balanceParams) throws Exception {
        // ... Le reste de la méthode generateBalanceReport ...
        // Le code existant pour la génération de rapport est correct.
        // Je le remets ici pour que le fichier soit complet.
        String emplacementId = balanceParams.getEmplacementId();
        String reportFileName;
        Map<String, Object> parameters = new HashMap<>();
        List<BalanceDTO> reportData = new ArrayList<>();
        String reportDirectory = Constant.REPORTDEPOT;

        try {
            SummaryDTO summary;
            if ("ALL".equalsIgnoreCase(emplacementId)) {
                reportFileName = "balance_all_depots.jrxml";
                JSONObject depotsJson = magasinService.findAllDepots("", Constant.FINDALLDEPOT);
                JSONArray depotsArray = depotsJson.getJSONArray("data");

                for (int i = 0; i < depotsArray.length(); i++) {
                    JSONObject depotObj = depotsArray.getJSONObject(i);
                    BalanceParamsDTO depotParams = BalanceParamsDTO.builder().dtStart(balanceParams.getDtStart())
                            .dtEnd(balanceParams.getDtEnd()).emplacementId(depotObj.getString("lgEMPLACEMENTID"))
                            .build();

                    GenericDTO depotGenericData = this.getBalanceVenteCaisseData(depotParams);
                    for (BalanceDTO balance : depotGenericData.getBalances()) {
                        balance.setDepotName(depotObj.getString("strNAME"));
                        reportData.add(balance);
                    }
                }
                JSONObject allDataJson = this.getBalanceForAllDepots(balanceParams);
                summary = this.convertJsonToSummaryDto(allDataJson.optJSONObject("metaData"));

            } else {
                reportFileName = "balance_single_depot.jrxml";
                GenericDTO genericData = this.getBalanceVenteCaisseData(balanceParams);
                reportData = genericData.getBalances();
                summary = genericData.getSummary();
                try {
                    TEmplacement depot = em.find(TEmplacement.class, emplacementId);
                    parameters.put("P_DEPOT_NAME", depot != null ? depot.getStrNAME() : "Inconnu");
                } catch (Exception e) {
                    parameters.put("P_DEPOT_NAME", "Inconnu");
                }
            }

            parameters.put("P_START_DATE", balanceParams.getDtStart());
            parameters.put("P_END_DATE", balanceParams.getDtEnd());
            parameters.put("P_MONTANT_TTC", summary.getMontantTTC());
            parameters.put("P_MONTANT_HT", summary.getMontantHT());
            parameters.put("P_MONTANT_TVA", summary.getMontantTva());
            parameters.put("P_MONTANT_NET", summary.getMontantNet());
            parameters.put("P_MARGE", summary.getMarge());
            parameters.put("P_MONTANT_REMISE", summary.getMontantRemise());
            parameters.put("P_NBRE_VENTE", (long) summary.getNbreVente());
            parameters.put("P_PANIER_MOYEN", summary.getPanierMoyen());
            parameters.put("P_MONTANT_ACHAT", summary.getMontantAchat());
            parameters.put("P_MONTANT_TP", summary.getMontantTp());
            parameters.put("P_MONTANT_ESP", summary.getMontantEsp());
            parameters.put("P_MONTANT_CHEQUE", summary.getMontantCheque());
            parameters.put("P_MONTANT_CB", summary.getMontantCB());
            parameters.put("P_MONTANT_VIREMENT", summary.getMontantVirement());
            parameters.put("P_MOBILE_PAYMENT", summary.getMontantMobilePayment());
            parameters.put("P_POINTS_FIDELITE", summary.getMontantPointsFidelite());

            String reportPath = reportDirectory + reportFileName;
            InputStream reportStream = new FileInputStream(reportPath);
            JasperReport jasperReport = JasperCompileManager.compileReport(reportStream);
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), new JRBeanCollectionDataSource(reportData));
            return JasperExportManager.exportReportToPdf(jasperPrint);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur majeure lors de la generation du rapport PDF.", e);
            throw e;
        }
    }

    private SummaryDTO convertJsonToSummaryDto(JSONObject metaDataJson) {
        SummaryDTO summary = new SummaryDTO();
        if (metaDataJson != null) {
            summary.setMontantTTC(metaDataJson.optLong("montantTTC"));
            summary.setMontantNet(metaDataJson.optLong("montantNet"));
            summary.setMarge(metaDataJson.optLong("marge"));
            summary.setNbreVente(metaDataJson.optInt("nbreVente"));
            summary.setPanierMoyen(metaDataJson.optLong("panierMoyen"));
            summary.setMontantAchat(metaDataJson.optLong("montantAchat"));
            summary.setRatioVA(metaDataJson.optDouble("ratioVA"));
            summary.setRationAV(metaDataJson.optDouble("rationAV"));
            summary.setMontantEsp(metaDataJson.optLong("montantEsp"));
            summary.setMontantCheque(metaDataJson.optLong("montantCheque"));
            summary.setMontantCB(metaDataJson.optLong("montantCB"));
            summary.setMontantMobilePayment(metaDataJson.optLong("montantMobilePayment"));
            summary.setMontantPointsFidelite(metaDataJson.optLong("montantPointsFidelite"));
            summary.setMontantTicketMonnaieUtilise(metaDataJson.optLong("montantTicketMonnaieUtilise"));
            summary.setMontantHT(metaDataJson.optLong("montantHT"));
            summary.setMontantTva(metaDataJson.optLong("montantTva"));
            summary.setMontantRemise(metaDataJson.optLong("montantRemise"));
            summary.setMontantTp(metaDataJson.optLong("montantTp"));
            summary.setMontantVirement(metaDataJson.optLong("montantVirement"));
        }
        return summary;
    }
}
