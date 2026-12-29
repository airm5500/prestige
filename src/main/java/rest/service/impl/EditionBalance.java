package rest.service.impl;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.dto.BalanceEditionLigneDTO;

/**
 * L'edition de la balance vente / caisse dans sa nouvelle presentation (retour des tests du 09/09) : les memes blocs
 * que l'ecran, construits a partir de la MEME reponse JSON que l'ecran (lignes, resume, ventilation). Ce que le PDF
 * imprime est ce que l'ecran affiche.
 */
public final class EditionBalance {

    public static final String S_BALANCE = "BALANCE VENTE / CAISSE";
    public static final String S_RESUME = "RÉSUMÉ";
    public static final String S_CLIENTS = "CLIENTS ET VENTES";
    public static final String S_PART = "PART DANS LE CHIFFRE D'AFFAIRES";
    public static final String S_CAISSE = "CAISSE";
    public static final String S_TVA = "RÉPARTITION PAR TAUX DE TVA";

    // libelles courts : la colonne du PDF coupe au-dela d'une quarantaine de caracteres
    public static final String LIBELLE_PART_CLIENT = "    Part client des ventes à crédit";
    public static final String LIBELLE_TOTAL_CAISSE = "TOTAL CAISSE";
    public static final String LIBELLE_DIFFERE_CLIENT = "Différé clients";

    private EditionBalance() {
    }

    /** Les en-tetes de colonnes de chaque section, dans l'ordre des six valeurs. */
    public static Map<String, String[]> entetes() {
        Map<String, String[]> e = new HashMap<>();
        e.put(S_BALANCE, new String[] { "Ventes", "Brut TTC", "Remise", "Net TTC", "Espèces", "Mobile" });
        e.put(S_RESUME, new String[] { "Montant", "", "", "", "", "Montant" });
        e.put(S_CLIENTS, new String[] { "Clients", "% clients", "Montant net", "% ventes", "", "" });
        e.put(S_PART, new String[] { "Montant", "% du CA", "Ventes", "% ventes", "", "" });
        e.put(S_CAISSE, new String[] { "Nombre", "Montant", "", "", "", "" });
        e.put(S_TVA, new String[] { "HT", "TVA", "TTC", "% TTC", "", "" });
        return e;
    }

    /**
     * Les indicateurs du bandeau de tete de l'edition (retours du 12/09, point 10) : chiffre d'affaires net, marge,
     * nombre de ventes, panier moyen, especes, lus dans le resume de la vue.
     */
    public static Map<String, Object> indicateurs(JSONObject vue) {
        JSONObject resume = vue == null ? null : vue.optJSONObject("metaData");
        resume = resume == null ? new JSONObject() : resume;
        Map<String, Object> m = new HashMap<>();
        m.put("P_KPI_CA", n(resume.optLong("montantNet", resume.optLong("montantTTC"))));
        m.put("P_KPI_MARGE", n(resume.optLong("marge")));
        m.put("P_KPI_VENTES", n(resume.optLong("nbreVente")));
        m.put("P_KPI_PANIER", n(resume.optLong("panierMoyen")));
        m.put("P_KPI_ESPECES", n(resume.optLong("montantEsp")));
        // retours du 12/09 : mobile money et ventes a credit a la suite des especes
        m.put("P_KPI_MOBILE", n(resume.optLong("montantMobilePayment")));
        JSONObject ventilation = vue == null ? null : vue.optJSONObject("ventilation");
        JSONObject credit = ventilation == null ? null : ventilation.optJSONObject("credit");
        m.put("P_KPI_CREDIT", n(credit == null ? 0L : credit.optLong("montant")));
        return m;
    }

    public static List<BalanceEditionLigneDTO> lignes(JSONObject vue) {
        List<BalanceEditionLigneDTO> l = new ArrayList<>();
        JSONArray balances = vue.optJSONArray("data");
        JSONObject resume = vue.optJSONObject("metaData");
        JSONObject v = vue.optJSONObject("ventilation");
        resume = resume == null ? new JSONObject() : resume;
        v = v == null ? new JSONObject() : v;

        // 1. la balance : COMPTANT, CREDIT (part des organismes), part client des ventes a credit, TOTAL
        for (int i = 0; balances != null && i < balances.length(); i++) {
            JSONObject b = balances.getJSONObject(i);
            if ("VO".equals(b.optString("typeVente"))) {
                // Retour du 15/12 : la ligne CREDIT ne porte que la part des organismes, comme l'indicateur CREDIT
                // du bandeau ; la part du client (remise, especes, mobile money) a sa propre ligne, le total reste.
                long tp = b.optLong("montantTp");
                long netClient = b.optLong("montantNet") - tp;
                l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, "CRÉDIT", false, false, n(b.optLong("nbreVente")), n(tp),
                        n(0), n(tp), n(0), n(0)));
                if (netClient != 0 || b.optLong("montantRemise") != 0 || b.optLong("montantEsp") != 0
                        || b.optLong("montantMobilePayment") != 0) {
                    l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, LIBELLE_PART_CLIENT, false, true, "",
                            n(b.optLong("montantTTC") - tp), n(b.optLong("montantRemise")), n(netClient),
                            n(b.optLong("montantEsp")), n(b.optLong("montantMobilePayment"))));
                }
                continue;
            }
            l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, typeVente(b.optString("typeVente")), false, false,
                    n(b.optLong("nbreVente")), n(b.optLong("montantTTC")), n(b.optLong("montantRemise")),
                    n(b.optLong("montantNet")), n(b.optLong("montantEsp")), n(b.optLong("montantMobilePayment"))));
        }
        l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, "TOTAL", true, false, n(resume.optLong("nbreVente")),
                n(resume.optLong("montantTTC")), n(resume.optLong("montantRemise")), n(resume.optLong("montantNet")),
                n(resume.optLong("montantEsp")), n(resume.optLong("montantMobilePayment"))));
        // Demande du 28/12 : les mois repris d'un autre logiciel, sous le TOTAL Prestige (inchange), comme a l'ecran
        JSONObject reprise = vue.optJSONObject("reprise");
        l.addAll(lignesReprise(reprise, resume));

        // 2. le resume
        String[][] kpis = { { "Montant vente", "montantTTC" }, { "Montant achat", "montantAchat" },
                { "Marge", "marge" }, { "Fonds de caisse", "fondCaisse" }, { "Règlements différés", "montantRegDiff" },
                { "Règlements tiers payant", "montantRegleTp" }, { "Entrées", "montantEntre" },
                { "Sorties", "montantSortie" }, { "Espèces", "montantEsp" }, { "Total espèces", "totalEspeces" },
                { "Mobile", "montantMobilePayment" }, { "Points fidélité", "montantPointsFidelite" },
                { "Ticket monnaie", "montantTicketMonnaieUtilise" }, { "Chèques", "montantCheque" },
                { "Virements", "montantVirement" }, { "Carte bancaire", "montantCB" }, { "Tiers payant", "montantTp" },
                { "Panier moyen", "panierMoyen" }, { "Nombre de ventes", "nbreVente" } };
        // Retours du 12/09 : le resume sur deux colonnes (libelle, montant | libelle, montant) pour occuper la page
        List<String[]> elements = new ArrayList<>(java.util.Arrays.asList(kpis));
        elements.add(new String[] { "Ratio V/A", null });
        int moitie = (elements.size() + 1) / 2;
        for (int i = 0; i < moitie; i++) {
            String[] gauche = elements.get(i);
            String[] droite = i + moitie < elements.size() ? elements.get(i + moitie) : null;
            l.add(new BalanceEditionLigneDTO(S_RESUME, 2, gauche[0], false, false, valeurResume(resume, gauche), "",
                    droite == null ? "" : droite[0], droite == null ? "" : valeurResume(resume, droite)));
        }

        if (reprise != null && reprise.optBoolean("present")) {
            l.add(new BalanceEditionLigneDTO(S_RESUME, 2, "Achats repris", false, false,
                    n(reprise.optLong("achatsTtc")), "", "Achats Prestige + repris",
                    n(reprise.optLong("totalAchats"))));
            if (RepriseSurPeriode.DETAILLEE.equals(reprise.optString("saisie"))) {
                l.add(new BalanceEditionLigneDTO(S_RESUME, 2, "Marge reprise", false, false, nv(reprise, "marge"), "",
                        "TVA reprise", nv(reprise, "tva")));
            }
        }

        // Demande du 10/12 : « Total caisse » en gras = especes + mobile money + carte bancaire + cheques.
        // Precision du 10/12 : differe laisse par les clients (retour du 20/12 : total de la colonne « Differe »,
        // libelle « Differe clients »). Demande du 11/12 : le differe
        // en face du total caisse, sur la meme ligne (une seule ligne au lieu de deux).
        JSONObject totalCaisse = v.optJSONObject("totalCaisse");
        // Retour du 20/12 : meme chiffre que le total de la colonne « Differe » de la balance (pas de second calcul).
        String differe = resume.has("montantDiff") ? n(resume.optLong("montantDiff")) : null;
        if (totalCaisse != null) {
            l.add(new BalanceEditionLigneDTO(S_RESUME, 2, LIBELLE_TOTAL_CAISSE, true, false,
                    n(totalCaisse.optLong("montant")), "", differe == null ? "" : LIBELLE_DIFFERE_CLIENT,
                    differe == null ? "" : differe));
        } else if (differe != null) {
            l.add(new BalanceEditionLigneDTO(S_RESUME, 2, LIBELLE_DIFFERE_CLIENT, false, false, differe, "", "", ""));
        }

        // 3. clients et ventes
        JSONObject comptant = v.optJSONObject("comptant"), credit = v.optJSONObject("credit");
        if (comptant != null && credit != null) {
            l.add(new BalanceEditionLigneDTO(S_CLIENTS, 3, "COMPTANT", false, false, n(comptant.optLong("ventes")),
                    p(comptant.optDouble("partVentes")), n(comptant.optLong("montant")),
                    p(comptant.optDouble("partMontant"))));
            l.add(new BalanceEditionLigneDTO(S_CLIENTS, 3, "CRÉDIT", false, false, n(credit.optLong("ventes")),
                    p(credit.optDouble("partVentes")), n(credit.optLong("montant")),
                    p(credit.optDouble("partMontant"))));
            // Demande du 10/12 : le credit est la part des organismes ; la part du client a sa ligne
            JSONObject partClient = v.optJSONObject("partClientCredit");
            if (partClient != null) {
                l.add(new BalanceEditionLigneDTO(S_CLIENTS, 3, LIBELLE_PART_CLIENT, false, true, "", "",
                        n(partClient.optLong("montant")), p(partClient.optDouble("partMontant"))));
            }
            l.add(new BalanceEditionLigneDTO(S_CLIENTS, 3, "TOTAL", true, false, n(v.optLong("totalVentes")), "100 %",
                    n(v.optLong("chiffreAffaires")), "100 %"));
        }

        // 4. part dans le chiffre d'affaires
        JSONObject especes = v.optJSONObject("especes"), mobile = v.optJSONObject("mobile"),
                creditCa = v.optJSONObject("creditCa");
        if (especes != null) {
            l.add(part("Espèces", especes, false));
        }
        if (mobile != null) {
            l.add(part("Mobile money", mobile, false));
            JSONArray operateurs = mobile.optJSONArray("operateurs");
            for (int i = 0; operateurs != null && i < operateurs.length(); i++) {
                JSONObject o = operateurs.getJSONObject(i);
                l.add(part("    " + o.optString("libelle"), o, true));
            }
        }
        JSONArray modes = v.optJSONArray("modes");
        for (int i = 0; modes != null && i < modes.length(); i++) {
            JSONObject m = modes.getJSONObject(i);
            if (!m.optBoolean("mobile") && !"1".equals(m.optString("modeId"))) {
                l.add(part(m.optString("libelle"), m, false));
            }
        }
        if (creditCa != null && credit != null) {
            l.add(new BalanceEditionLigneDTO(S_PART, 4, "Part tiers payant (sur ventes à crédit)", false, false,
                    n(creditCa.optLong("montant")), p(creditCa.optDouble("part")), n(credit.optLong("ventes")),
                    p(credit.optDouble("partVentes"))));
        }

        // 5. caisse
        JSONObject caisse = v.optJSONObject("caisse");
        if (caisse != null) {
            l.add(mvt("Mouvements de caisse", caisse.optJSONObject("mouvements"), false));
            l.add(mvt("    Entrées", caisse.optJSONObject("entrees"), true));
            l.add(mvt("    Sorties", caisse.optJSONObject("sorties"), true));
            l.add(mvt("Règlements tiers payant", caisse.optJSONObject("reglementsTp"), false));
            l.add(mvt("Règlements différés", caisse.optJSONObject("reglementsDifferes"), false));
            l.add(mvt("Ventes à crédit", caisse.optJSONObject("ventesCredit"), false));
            // Demande du 04/12 : total des especes (ventes + mouvements de caisse en especes)
            JSONObject te = caisse.optJSONObject("totalEspeces");
            if (te != null) {
                l.add(new BalanceEditionLigneDTO(S_CAISSE, 5, "TOTAL ESPÈCES (ventes + mouvements)", true, false, "",
                        n(te.optLong("montant"))));
                // retour du 18/12 : pas de ligne « dont especes hors chiffre d'affaires » (non demandee) ; ces especes
                // restent dans le total
            }
        }

        // 6. TVA
        JSONArray tva = v.optJSONArray("tva");
        for (int i = 0; tva != null && i < tva.length(); i++) {
            JSONObject t = tva.getJSONObject(i);
            l.add(new BalanceEditionLigneDTO(S_TVA, 6, t.optInt("taux") + " %", false, false, n(t.optLong("montantHt")),
                    n(t.optLong("montantTva")), n(t.optLong("montantTtc")), p(t.optDouble("part"))));
        }
        return l;
    }

    private static String valeurResume(JSONObject resume, String[] element) {
        return element[1] == null ? String.valueOf(resume.opt("ratioVA")) : n(resume.optLong(element[1]));
    }

    private static BalanceEditionLigneDTO part(String libelle, JSONObject o, boolean secondaire) {
        return new BalanceEditionLigneDTO(S_PART, 4, libelle, false, secondaire, n(o.optLong("montant")),
                p(o.optDouble("part")), n(o.optLong("ventes")), p(o.optDouble("partVentes")));
    }

    private static BalanceEditionLigneDTO mvt(String libelle, JSONObject o, boolean secondaire) {
        JSONObject x = o == null ? new JSONObject() : o;
        return new BalanceEditionLigneDTO(S_CAISSE, 5, libelle, false, secondaire, n(x.optLong("nombre")),
                n(x.optLong("montant")));
    }

    public static String typeVente(String v) {
        if ("VNO".equals(v)) {
            return "COMPTANT";
        }
        if ("VO".equals(v)) {
            return "CRÉDIT";
        }
        return v == null ? "" : v;
    }

    public static final String LIBELLE_REPRIS = "Repris d'un autre logiciel";
    public static final String LIBELLE_TOTAL_REPRIS = "PRESTIGE + REPRIS";

    /**
     * Demande du 28/12 : lignes de la balance pour les mois repris d'un autre logiciel (bloc « reprise » de la vue) :
     * ligne reprise (net = brut = CA TTC repris), detail comptant / credit en saisie detaillee, total « Prestige +
     * repris », mention des mois couverts en partie. Rien si la periode n'a pas de mois repris.
     */
    static List<BalanceEditionLigneDTO> lignesReprise(JSONObject r, JSONObject resume) {
        List<BalanceEditionLigneDTO> l = new ArrayList<>();
        if (r == null) {
            return l;
        }
        if (r.optBoolean("present")) {
            long ca = r.optLong("caTtc");
            l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, LIBELLE_REPRIS + (r.optBoolean("estime") ? " (estimé)" : ""),
                    false, false, nv(r, "nbVentes"), n(ca), "", n(ca), "", ""));
            if (RepriseSurPeriode.DETAILLEE.equals(r.optString("saisie"))) {
                l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, "    dont comptant", false, true, "", "", "",
                        nv(r, "comptant"), "", ""));
                l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, "    dont crédit", false, true, "", "", "",
                        nv(r, "credit"), "", ""));
            }
            String ventes = r.isNull("nbVentes") ? "" : n(resume.optLong("nbreVente") + r.optLong("nbVentes"));
            l.add(new BalanceEditionLigneDTO(S_BALANCE, 1, LIBELLE_TOTAL_REPRIS, true, false, ventes,
                    n(resume.optLong("montantTTC") + ca), n(resume.optLong("montantRemise")), n(r.optLong("totalCa")),
                    "", ""));
        }
        JSONArray partiels = r.optJSONArray("moisPartiels");
        if (partiels != null && partiels.length() > 0) {
            List<String> m = new ArrayList<>();
            for (int i = 0; i < partiels.length(); i++) {
                m.add(partiels.optString(i));
            }
            l.add(new BalanceEditionLigneDTO(S_BALANCE, 1,
                    (RepriseSurPeriode.PRORATA.equals(r.optString("periodePartielle")) ? "    Estimé au prorata : "
                            : "    Non compté (mois partiel) : ") + String.join(", ", m),
                    false, true, "", "", "", "", "", ""));
        }
        return l;
    }

    /** Montant facultatif : vide s'il est absent ou nul (null). */
    private static String nv(JSONObject o, String cle) {
        return o == null || !o.has(cle) || o.isNull(cle) ? "" : n(o.optLong(cle));
    }

    /** Nombre entier avec separateur de milliers (espace), quelle que soit la locale de la machine. */
    public static String n(long valeur) {
        return NumberFormat.getIntegerInstance(Locale.FRANCE).format(valeur).replace('\u202f', ' ').replace('\u00a0',
                ' ');
    }

    public static String p(double valeur) {
        return String.format(Locale.FRANCE, "%.1f %%", Double.isNaN(valeur) ? 0D : valeur);
    }
}
