package rest.service.impl;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.SummaryDTO;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.dto.BalanceVenteItemDTO;
import rest.service.dto.ModeReglementMontantDTO;
import util.Constant;
import util.DateConverter;

/**
 * La ventilation de la balance vente / caisse (retour du 09/09, point 4).
 *
 * <p>
 * Le document affiche sous les lignes VO / VNO repond a des questions que la balance ne posait pas : quelle part des
 * clients paie comptant, quelle part du chiffre d'affaires passe par le mobile money et par quel operateur, combien de
 * mouvements de caisse, de reglements tiers payant, de ventes a credit. Tout est calcule ICI, a partir des chiffres que
 * la balance a deja produits : aucune nouvelle requete, donc aucun risque que le document et la grille au-dessus ne
 * racontent pas la meme chose.
 * </p>
 *
 * <p>
 * Classe pure, sans base ni conteneur, pour etre verifiee a la main dans un test unitaire.
 * </p>
 */
public final class VentilationBalance {

    private VentilationBalance() {
    }

    /**
     * @param balances
     *            les lignes VNO (comptant) et VO (credit) de la balance
     * @param summary
     *            le resume de la balance (chiffre d'affaires net, especes, mobile, tiers payant...)
     * @param modes
     *            le montant encaisse par mode de reglement, tous modes confondus
     * @param mouvements
     *            les autres mouvements de caisse (fonds, entrees, sorties, reglements differes et tiers payant), avec
     *            leur nombre
     */
    public static JSONObject construire(List<BalanceDTO> balances, SummaryDTO summary,
            List<ModeReglementMontantDTO> modes, List<BalanceVenteItemDTO> mouvements) {
        BalanceDTO comptant = ligne(balances, Constant.VENTE_COMPTANT);
        BalanceDTO credit = ligne(balances, Constant.VENTE_ASSURANCE);
        long ventesComptant = comptant == null ? 0 : comptant.getNbreVente();
        long ventesCredit = credit == null ? 0 : credit.getNbreVente();
        long montantComptant = comptant == null ? 0 : comptant.getMontantNet();
        long netCredit = credit == null ? 0 : credit.getMontantNet();
        /*
         * Demande du 10/12 : « Credit » ne montre que la part prise en charge par les organismes. La part du client
         * d'une vente a credit (payee au comptoir en especes, mobile money... ou laissee en differe) a sa propre ligne,
         * pour que chaque montant ne soit compte qu'une fois et que le total reste le chiffre d'affaires.
         */
        long montantCredit = partTiersPayant(credit);
        long partClientCredit = netCredit - montantCredit;
        long totalVentes = ventesComptant + ventesCredit;
        // Le chiffre d'affaires de reference est le net TTC de la balance : c'est lui que la colonne « % »
        // de la grille utilise deja pour repartir VO et VNO.
        long chiffreAffaires = summary == null ? montantComptant + netCredit : summary.getMontantNet();

        JSONObject json = new JSONObject();
        json.put("totalVentes", totalVentes).put("chiffreAffaires", chiffreAffaires);
        JSONObject blocComptant = bloc(ventesComptant, montantComptant, totalVentes, chiffreAffaires);
        JSONObject blocCredit = bloc(ventesCredit, montantCredit, totalVentes, chiffreAffaires);
        double partClient = pourcentage(partClientCredit, chiffreAffaires);
        // Retour du 15/12 : des parts arrondies une a une pouvaient faire 100,1 %. Quand tout est positif et que les
        // lignes font bien le total, une part est le complement a 100 des autres.
        if (totalVentes > 0 && ventesComptant >= 0 && ventesCredit >= 0) {
            blocCredit.put("partVentes", complement(blocComptant.getDouble("partVentes")));
        }
        if (chiffreAffaires > 0 && montantComptant >= 0 && montantCredit >= 0 && partClientCredit >= 0
                && montantComptant + montantCredit + partClientCredit == chiffreAffaires) {
            // le reliquat d'arrondi va a la plus grosse part : une petite part ne devient jamais negative
            double pComptant = blocComptant.getDouble("partMontant");
            double pCredit = blocCredit.getDouble("partMontant");
            if (montantComptant >= montantCredit && montantComptant >= partClientCredit) {
                blocComptant.put("partMontant", complement(pCredit + partClient));
            } else if (montantCredit >= partClientCredit) {
                blocCredit.put("partMontant", complement(pComptant + partClient));
            } else {
                partClient = complement(pComptant + pCredit);
            }
        }
        json.put("comptant", blocComptant);
        json.put("credit", blocCredit);
        json.put("partClientCredit", new JSONObject().put("montant", partClientCredit).put("partMontant", partClient));

        // Les modes, du plus encaisse au moins encaisse ; le mobile est en plus regroupe avec ses operateurs.
        List<ModeReglementMontantDTO> tries = new ArrayList<>(modes == null ? List.of() : modes);
        tries.sort(Comparator.comparingLong(ModeReglementMontantDTO::getMontant).reversed()
                .thenComparing(ModeReglementMontantDTO::getLibelle, String.CASE_INSENSITIVE_ORDER));
        JSONArray listeModes = new JSONArray();
        JSONArray operateurs = new JSONArray();
        long montantMobile = 0;
        long montantEspeces = 0;
        long ventesMobile = 0;
        long ventesEspeces = 0;
        for (ModeReglementMontantDTO mode : tries) {
            // Le nombre de ventes reglees dans ce mode et sa part du nombre total de ventes (retour des tests
            // du 09/09). Une vente reglee moitie especes, moitie mobile compte dans les deux modes.
            JSONObject o = new JSONObject().put("modeId", mode.getModeId()).put("libelle", mode.getLibelle())
                    .put("mobile", mode.isMobile()).put("montant", mode.getMontant())
                    .put("part", pourcentage(mode.getMontant(), chiffreAffaires)).put("ventes", mode.getVentes())
                    .put("partVentes", pourcentage(mode.getVentes(), totalVentes));
            listeModes.put(o);
            if (mode.isMobile()) {
                montantMobile += mode.getMontant();
                ventesMobile += mode.getVentes();
                operateurs.put(o);
            } else if (Constant.MODE_ESP.equals(mode.getModeId())) {
                montantEspeces += mode.getMontant();
                ventesEspeces += mode.getVentes();
            }
        }
        json.put("modes", listeModes);
        json.put("mobile",
                new JSONObject().put("montant", montantMobile).put("part", pourcentage(montantMobile, chiffreAffaires))
                        .put("ventes", ventesMobile).put("partVentes", pourcentage(ventesMobile, totalVentes))
                        .put("operateurs", operateurs));
        json.put("especes",
                new JSONObject().put("montant", montantEspeces)
                        .put("part", pourcentage(montantEspeces, chiffreAffaires)).put("ventes", ventesEspeces)
                        .put("partVentes", pourcentage(ventesEspeces, totalVentes)));
        // La part a credit du chiffre d'affaires : ce que les organismes doivent, et non ce que les clients
        // ont verse au comptoir.
        long montantTp = summary == null ? 0 : summary.getMontantTp();
        json.put("creditCa",
                new JSONObject().put("montant", montantTp).put("part", pourcentage(montantTp, chiffreAffaires)));

        JSONObject caisse = new JSONObject();
        caisse.put("fondCaisse", mouvement(mouvements, DateConverter.MVT_FOND_CAISSE));
        caisse.put("entrees", mouvement(mouvements, DateConverter.MVT_ENTREE_CAISSE));
        caisse.put("sorties", mouvement(mouvements, DateConverter.MVT_SORTIE_CAISSE));
        caisse.put("reglementsTp", mouvement(mouvements, DateConverter.MVT_REGLE_TP));
        caisse.put("reglementsDifferes", mouvement(mouvements, DateConverter.MVT_REGLE_DIFF));
        // Ticket monnaie (lot 2) : a part des entrees et sorties ordinaires.
        caisse.put("ticketMonnaieConserve",
                mouvement(mouvements, rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_CONSERVE));
        caisse.put("ticketMonnaieRembourse",
                mouvement(mouvements, rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_REMBOURSE));
        JSONObject entrees = caisse.getJSONObject("entrees");
        JSONObject sorties = caisse.getJSONObject("sorties");
        caisse.put("mouvements", new JSONObject().put("nombre", entrees.getLong("nombre") + sorties.getLong("nombre"))
                .put("montant", entrees.getLong("montant") - sorties.getLong("montant")));
        caisse.put("ventesCredit", new JSONObject().put("nombre", ventesCredit).put("montant", montantCredit));
        // Demande du 04/12 : total des especes = especes des ventes + especes de tous les mouvements de caisse
        // (entrees, sorties, reglements tiers payant et differes, ticket monnaie), meme regle que le ticket Z.
        long especesVentes = summary == null ? 0 : summary.getMontantEsp();
        long especesMouvements = 0;
        for (BalanceVenteItemDTO m : mouvements == null ? List.<BalanceVenteItemDTO> of() : mouvements) {
            especesMouvements += m.getMontantEspeces() == null ? 0 : m.getMontantEspeces().longValue();
        }
        // Retour du 05/12 : les especes des produits hors chiffre d'affaires sont dans le tiroir (comme au ticket Z)
        long especesHorsCa = summary == null ? 0 : summary.getMontantEspHorsCa();
        caisse.put("totalEspeces",
                new JSONObject().put("ventes", especesVentes).put("horsCa", especesHorsCa)
                        .put("mouvements", especesMouvements)
                        .put("montant", totalEspeces(especesVentes, especesHorsCa, especesMouvements)));
        json.put("caisse", caisse);
        json.put("totalCaisse", totalCaisse(summary));
        /*
         * Precision du 10/12 : le resume ne montrait que les reglements de differes. Le differe laisse par les clients
         * (reste a payer, hors part des organismes) a sa propre ligne. Retour du 20/12 : une vente au comptant laissee
         * en differe en fait partie (elle n'apparaissait pas : 0), en plus des ventes a credit.
         */
        long differeComptant = comptant == null ? 0 : comptant.getMontantDiff();
        long differeCredit = credit == null ? 0 : credit.getMontantDiff();
        json.put("differeClients", new JSONObject().put("montant", differeComptant + differeCredit)
                .put("comptant", differeComptant).put("credit", differeCredit));
        return json;
    }

    /**
     * Part des organismes (tiers payants) dans les ventes a credit : somme signee des mouvements, annulations comprises
     * (une annulation contrepasse le net et la part des organismes). Aucun bornage : borner a zero deplacait toute la
     * contrepassation vers la part client (retour Codex du 10/12) ; CREDIT reste egal a « Part tiers payant ».
     */
    static long partTiersPayant(BalanceDTO credit) {
        return credit == null ? 0 : credit.getMontantTp();
    }

    /**
     * Demande du 10/12 : « Total caisse » du resume = especes + mobile money + carte bancaire + cheques encaisses sur
     * les ventes de la periode (comme l'ancienne balance, sans fonds de caisse, mouvements ni virements).
     */
    static JSONObject totalCaisse(SummaryDTO summary) {
        long especes = summary == null ? 0 : summary.getMontantEsp();
        long mobile = summary == null ? 0 : summary.getMontantMobilePayment();
        long carte = summary == null ? 0 : summary.getMontantCB();
        long cheques = summary == null ? 0 : summary.getMontantCheque();
        return new JSONObject().put("especes", especes).put("mobile", mobile).put("carte", carte)
                .put("cheques", cheques).put("montant", especes + mobile + carte + cheques);
    }

    private static BalanceDTO ligne(List<BalanceDTO> balances, String typeVente) {
        if (balances == null) {
            return null;
        }
        return balances.stream().filter(b -> typeVente.equals(b.getTypeVente())).findFirst().orElse(null);
    }

    private static JSONObject bloc(long ventes, long montant, long totalVentes, long chiffreAffaires) {
        return new JSONObject().put("ventes", ventes).put("montant", montant)
                .put("partVentes", pourcentage(ventes, totalVentes))
                .put("partMontant", pourcentage(montant, chiffreAffaires));
    }

    private static JSONObject mouvement(List<BalanceVenteItemDTO> mouvements, String typeMvtCaisse) {
        long nombre = 0;
        long montant = 0;
        for (BalanceVenteItemDTO m : mouvements == null ? List.<BalanceVenteItemDTO> of() : mouvements) {
            if (typeMvtCaisse.equals(m.getTypeMvtCaisse())) {
                nombre += m.getNombre();
                montant += Objects.isNull(m.getMontantTTC()) ? 0 : m.getMontantTTC().longValue();
            }
        }
        return new JSONObject().put("nombre", nombre).put("montant", montant);
    }

    /**
     * La repartition du chiffre par taux de TVA (retour des tests du 09/09) : une ligne par taux, avec le HT, la TVA,
     * le TTC et la part du TTC total, du taux le plus represente au moins represente.
     */
    public static JSONArray tva(List<commonTasks.dto.TvaDTO> lignes) {
        JSONArray resultat = new JSONArray();
        List<commonTasks.dto.TvaDTO> triees = new ArrayList<>(lignes == null ? List.of() : lignes);
        long totalTtc = 0;
        for (commonTasks.dto.TvaDTO l : triees) {
            totalTtc += l.getMontantTtc();
        }
        // Retour des tests du 09/09 : les taux dans l'ordre naturel (0, 9, 18...), pas par montant.
        triees.sort(Comparator.comparingInt(l -> l.getTaux() == null ? 0 : l.getTaux()));
        for (commonTasks.dto.TvaDTO l : triees) {
            resultat.put(new JSONObject().put("taux", l.getTaux() == null ? 0 : l.getTaux())
                    .put("montantHt", l.getMontantHt()).put("montantTva", l.getMontantTva())
                    .put("montantTtc", l.getMontantTtc()).put("part", pourcentage(l.getMontantTtc(), totalTtc)));
        }
        return resultat;
    }

    /**
     * Total des especes de la periode = especes des ventes (chiffre d'affaires) + especes des produits hors chiffre
     * d'affaires (retour du 05/12) + especes des mouvements de caisse (demande du 04/12). Egal au « TOTAL ESP » du
     * ticket Z de la meme journee.
     */
    public static long totalEspeces(long especesVentes, long especesHorsCa, long especesMouvements) {
        return especesVentes + especesHorsCa + especesMouvements;
    }

    /** Ce qui manque pour faire 100 %, a une decimale. */
    static double complement(double autres) {
        return BigDecimal.valueOf(100).subtract(BigDecimal.valueOf(autres)).setScale(1, RoundingMode.HALF_UP)
                .doubleValue();
    }

    /** Part en pourcentage, a une decimale ; zero quand le total est nul. */
    public static double pourcentage(long valeur, long total) {
        if (total == 0) {
            return 0d;
        }
        return BigDecimal.valueOf(valeur).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(Math.abs(total)), 1, RoundingMode.HALF_UP).doubleValue();
    }
}
