package rest.service.impl.interactions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import rest.service.impl.MonographieServiceImpl;
import util.interactions.InteractionsLocales;
import util.interactions.MiseAJourMayite;
import util.interactions.TexteInteractions;

/**
 * Mise a jour Mayite et menu « Interactions » sur la copie locale de la base (DB_TEST, jamais une base de production),
 * par le vrai service et le vrai pilote, avec un faux Mayite (aucun appel au site). Bilan avant / apres : chaque
 * operation laisse exactement les traces attendues ; chaque donnee ecrite est relue par son lecteur (vente, liste du
 * menu, etat, journal, Gestion DCI). Toutes les donnees du test portent la marque ZZAUDIT et sont retirees a la fin.
 */
class InteractionsServiceBaseTest {

    static final String USER = "ZZAUDIT-TEST";
    static final String[][] DCI = { { "ZZAUDIT-D1", "ZZAUDIT ALPHA" }, { "ZZAUDIT-D2", "ZZAUDIT BETA + ZZAUDIT GAMMA" },
            { "ZZAUDIT-D3", "ZZAUDIT DELTA" }, { "ZZAUDIT-D4", "ZZAUDIT WARF" } };
    /** article, nom, DCI (null : sans DCI). */
    static final String[][] ARTICLES = { { "ZZAUDIT-F1", "ZZAUDIT ALPHA 500 MG", "ZZAUDIT-D1" },
            { "ZZAUDIT-F2", "ZZAUDIT BETAGAM SIROP", "ZZAUDIT-D2" }, { "ZZAUDIT-F3", "ZZAUDIT DELTA 20", "ZZAUDIT-D3" },
            { "ZZAUDIT-F4", "ZZAUDIT WARF 5", "ZZAUDIT-D4" }, { "ZZAUDIT-F5", "ZZAUDIT ALPHA 1 G", "ZZAUDIT-D1" },
            { "ZZAUDIT-F6", "ZZAUDIT SIROP ENFANT", null }, { "ZZAUDIT-F7", "ZZAUDIT COMPRIME", null } };

    static final String ALPHA_V1 = "Association contre-indiquée avec ZZAUDIT DELTA. Association déconseillée avec la "
            + "classe ZZAUDIT CLASSE K. Prudence avec ZZAUDIT GAMMA. Contre-indiqué avec ZZAUDIT WARF.";
    static final String ALPHA_V2 = "Association contre-indiquée avec ZZAUDIT DELTA. Association déconseillée avec la "
            + "classe ZZAUDIT CLASSE K. Contre-indiqué avec ZZAUDIT WARF.";

    Connection cx;
    InteractionsService svc;
    String repriseAvant;
    /** cle DCI -> texte de la rubrique interactions de la fausse monographie. */
    final Map<String, String> textes = new HashMap<>();
    int appelsSource;

    @BeforeEach
    void preparer() throws Exception {
        String base = BaseJdbc.base();
        assumeTrue(base != null, "DB_TEST et ~/.prestige-e2e.cnf absents : test sur base ignore");
        cx = BaseJdbc.connexion(base);
        nettoyer();
        repriseAvant = BaseJdbc.q(cx,
                "SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_INTERACTIONS_MAJ_REPRISE'");
        svc = new InteractionsService();
        svc.em = BaseJdbc.em(cx);
        for (String[] d : DCI) {
            BaseJdbc.exec(cx, "INSERT INTO t_dci (lg_DCI_ID, str_NAME, str_STATUT, dt_CREATED) VALUES ('" + d[0]
                    + "', '" + d[1] + "', 'enable', NOW())");
        }
        int i = 0;
        for (String[] a : ARTICLES) {
            BaseJdbc.exec(cx,
                    "INSERT INTO t_famille (lg_FAMILLE_ID, lg_FAMILLE_PARENT_ID, int_CIP, str_NAME,"
                            + " str_DESCRIPTION, str_STATUT, dt_CREATED, lg_CODE_ACTE_ID, lg_ZONE_GEO_ID, lg_FORME_ID,"
                            + " lg_FABRIQUANT_ID, lg_INDICATEUR_REAPPROVISIONNEMENT_ID, lg_CODE_TVA_ID, lg_REMISE_ID)"
                            + " VALUES ('" + a[0] + "', '', 'ZZA" + (++i) + "', '" + a[1] + "', '" + a[1]
                            + "', 'enable', NOW(), NULL, NULL, NULL, NULL, NULL, NULL, NULL)");
            if (a[2] != null) {
                BaseJdbc.exec(cx, "INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT,"
                        + " dt_CREATED) VALUES ('" + a[0] + "-L', '" + a[0] + "', '" + a[2] + "', 'enable', NOW())");
            }
        }
        BaseJdbc.exec(cx,
                "INSERT INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE, str_CLE_DCI,"
                        + " str_LIBELLE_DCI, str_SOURCE, dt_CREATED) VALUES ('zzaudit classe k', 'ZZAUDIT CLASSE K',"
                        + " 'zzaudit delta', 'ZZAUDIT DELTA', 'FICHIER', NOW())");
        // Couple deja relu par l'officine : la mise a jour ne doit jamais le toucher, meme si Mayite le dit plus grave.
        BaseJdbc.exec(cx, "INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A,"
                + " str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_SOURCE, str_ORIGINE,"
                + " bool_ACTIF, bool_A_RELIRE, lg_USER_ID, dt_CREATED) VALUES ('ZZAUDIT-RELU', 'DCI', 'zzaudit alpha',"
                + " 'ZZAUDIT ALPHA', 'DCI', 'zzaudit warf', 'ZZAUDIT WARF', 1, '" + InteractionsLocales.niveau(1)
                + "', 'Relu par l''officine', 'MAYITE', 'zzaudit alpha', 1, 0, '" + USER + "', '2026-01-01 10:00:00')");
        textes.put("zzaudit alpha", ALPHA_V1);
        textes.put("zzaudit delta", "Surveillance avec ZZAUDIT ALPHA.");
    }

    @AfterEach
    void retirer() throws Exception {
        if (cx == null) {
            return;
        }
        try {
            nettoyer();
            BaseJdbc.exec(cx, "UPDATE t_parameters SET str_VALUE = '" + repriseAvant.replace("'", "''")
                    + "' WHERE str_KEY = 'KEY_INTERACTIONS_MAJ_REPRISE'");
            assertEquals("0|0|0|0|0|0|0", BaseJdbc.q(cx, "SELECT CONCAT_WS('|',"
                    + " (SELECT COUNT(*) FROM t_interaction WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%'),"
                    + " (SELECT COUNT(*) FROM t_interaction_classe WHERE str_CLE_CLASSE LIKE 'zzaudit%'),"
                    + " (SELECT COUNT(*) FROM t_interaction_proposition_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'),"
                    + " (SELECT COUNT(*) FROM t_interaction_maj WHERE lg_USER_ID = '" + USER + "'),"
                    + " (SELECT COUNT(*) FROM t_famille_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'),"
                    + " (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'),"
                    + " (SELECT COUNT(*) FROM t_dci WHERE lg_DCI_ID LIKE 'ZZAUDIT%'))"), "donnees du test retirees");
        } finally {
            cx.close();
        }
    }

    void nettoyer() throws Exception {
        BaseJdbc.exec(cx, "DELETE FROM t_interaction WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%'");
        BaseJdbc.exec(cx, "DELETE FROM t_interaction_classe WHERE str_CLE_CLASSE LIKE 'zzaudit%'");
        BaseJdbc.exec(cx, "DELETE FROM t_interaction_proposition_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'");
        BaseJdbc.exec(cx, "DELETE FROM t_interaction_maj WHERE lg_USER_ID = '" + USER + "'");
        BaseJdbc.exec(cx, "DELETE FROM t_famille_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'");
        BaseJdbc.exec(cx, "DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'");
        BaseJdbc.exec(cx, "DELETE FROM t_dci WHERE lg_DCI_ID LIKE 'ZZAUDIT%'");
    }

    /** Faux Mayite : ne connait que les DCI ZZAUDIT et le mot « zzaudit ». */
    MiseAJourMayite.Source source() {
        return new MiseAJourMayite.Source() {
            @Override
            public JSONObject rechercher(String nom, String dci) {
                appelsSource++;
                JSONArray r = new JSONArray();
                if (!dci.isEmpty() && InteractionsLocales.cle(dci).startsWith("zzaudit")) {
                    r.put(new JSONObject().put("id", "MAY-" + InteractionsLocales.cle(dci)).put("nom", dci + " CP")
                            .put("dci", dci));
                }
                if ("zzaudit".equals(nom)) {
                    r.put(new JSONObject().put("id", "MAY-P").put("nom", "ZZAUDIT SIROP").put("dci", "ZZAUDIT ALPHA"));
                    r.put(new JSONObject().put("id", "MAY-Q").put("nom", "ZZAUDITX AUTRE").put("dci", "ZZAUDIT DELTA"));
                }
                return new JSONObject().put("resultats", r);
            }

            @Override
            public JSONObject monographie(String id) {
                appelsSource++;
                String cle = id.substring(4);
                JSONArray rub = new JSONArray().put(new JSONObject().put("titre", "Posologie").put("texte",
                        "Contre-indiqué avec ZZAUDIT DELTA (rubrique hors interactions)."));
                if (textes.containsKey(cle)) {
                    rub.put(new JSONObject().put("titre", "Contre indications et Interactions").put("texte",
                            textes.get(cle)));
                }
                return new JSONObject().put("id", id).put("rubriques", rub);
            }

            @Override
            public boolean arret(Exception e) {
                return false;
            }
        };
    }

    /** Depot reel (le service), comme InteractionsMayiteScheduler. */
    MiseAJourMayite.Depot depot() {
        return new MiseAJourMayite.Depot() {
            @Override
            public Map<String, String[]> connus() {
                return svc.connus();
            }

            @Override
            public List<String[]> dciUtilisees() {
                return svc.dciUtilisees();
            }

            @Override
            public List<String[]> articlesSansDci() {
                return svc.articlesSansDci();
            }

            @Override
            public String empreinte(String c) {
                return svc.empreinte(c);
            }

            @Override
            public int couples(String c) {
                return svc.couples(c);
            }

            @Override
            public int[] enregistrer(String c, String l, String r, String e, List<TexteInteractions.Trouve> t) {
                return svc.enregistrer(c, l, r, e, t);
            }

            @Override
            public void proposer(String f, String n, String r, String s) {
                svc.proposer(f, n, r, s);
            }

            @Override
            public String reprise() {
                return svc.reprise();
            }

            @Override
            public void reprise(String p) {
                svc.reprise(p);
            }
        };
    }

    MiseAJourMayite.Bilan miseAJour() {
        String id = svc.commencer(InteractionsService.MAYITE, "BOUTON", USER);
        assertNotNull(id, "une mise a jour peut commencer");
        assertNull(svc.commencer(InteractionsService.MAYITE, "BOUTON", USER), "pas deux mises a jour a la fois");
        MiseAJourMayite.Bilan b = MiseAJourMayite.executer(source(), depot(), 1_000_000, () -> {
        });
        svc.terminer(id, b);
        return b;
    }

    /** Couples ZZAUDIT en base, une ligne par couple (sans identifiant ni date de creation). */
    String couplesEnBase() throws Exception {
        return BaseJdbc.lignes(cx,
                "SELECT str_CLE_A, str_CLE_B, str_SOURCE, int_GRAVITE, str_NIVEAU, bool_ACTIF,"
                        + " bool_A_RELIRE, str_ORIGINE, str_REF_SOURCE, str_EMPREINTE, dt_UPDATED FROM t_interaction"
                        + " WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%'"
                        + " ORDER BY str_CLE_A, str_CLE_B, str_SOURCE");
    }

    /** Nombres de lignes des tables touchees, toutes lignes comprises. */
    String compte() throws Exception {
        return BaseJdbc.q(cx, "SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_interaction),"
                + " (SELECT COUNT(*) FROM t_interaction_classe), (SELECT COUNT(*) FROM t_interaction_proposition_dci),"
                + " (SELECT COUNT(*) FROM t_interaction_maj), (SELECT COUNT(*) FROM t_famille_dci),"
                + " (SELECT COUNT(*) FROM t_dci))");
    }

    static String diff(String avant, String apres) {
        String[] a = avant.split("\\|"), b = apres.split("\\|");
        int[] d = new int[a.length];
        for (int i = 0; i < a.length; i++) {
            d[i] = Integer.parseInt(b[i]) - Integer.parseInt(a[i]);
        }
        return Arrays.toString(d);
    }

    /** Alertes de vente pour ces articles, par le lecteur de la vente (table locale seule). */
    JSONArray vente(String... familles) throws Exception {
        MonographieServiceImpl m = new MonographieServiceImpl();
        Field f = MonographieServiceImpl.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(m, BaseJdbc.em(cx));
        Method lm = MonographieServiceImpl.class.getDeclaredMethod("interactionsLocales", List.class);
        lm.setAccessible(true);
        return (JSONArray) lm.invoke(m, Arrays.asList(familles));
    }

    /** « articleA+articleB cleA~cleB gN [relire] SOURCE », trie. */
    static List<String> lignesVente(JSONArray a) {
        List<String> r = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.getJSONObject(i);
            r.add(o.getString("produitA") + "+" + o.getString("produitB") + " "
                    + InteractionsLocales.cle(o.optString("classeA")) + "~"
                    + InteractionsLocales.cle(o.optString("classeB")) + " g" + o.getInt("gravite")
                    + (o.getBoolean("aRelire") ? " relire" : "") + " " + o.getString("source"));
        }
        r.sort(null);
        return r;
    }

    String reprise() throws Exception {
        return BaseJdbc.q(cx, "SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_INTERACTIONS_MAJ_REPRISE'");
    }

    @Test
    void miseAJourMayiteBilanAvantApresEtLecteurs() throws Exception {
        int journalAvant = Integer.parseInt(BaseJdbc.q(cx, "SELECT COUNT(*) FROM t_interaction_maj"));
        String avant = compte();
        String reluAvant = BaseJdbc.lignes(cx,
                "SELECT lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B, str_CLE_B,"
                        + " str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL, str_SOURCE, str_REF_SOURCE, str_ORIGINE,"
                        + " str_EXTRAIT, bool_ACTIF, bool_A_RELIRE, dt_SOURCE, lg_USER_ID, dt_CREATED, dt_UPDATED FROM t_interaction"
                        + " WHERE lg_INTERACTION_ID = 'ZZAUDIT-RELU'");

        // ---- 1re mise a jour
        MiseAJourMayite.Bilan b = miseAJour();
        assertEquals("TERMINEE", b.etat, b.message);
        assertEquals(4, b.lues, "4 monographies ZZAUDIT lues");
        assertEquals(3, b.crees, "alpha~delta, alpha~classe k, alpha~gamma");
        assertEquals(0, b.modifiees);
        assertEquals(2, b.inchangees, "couple relu garde + alpha~delta deja plus grave depuis la page alpha");
        assertEquals(2, b.propositions, "F6 et F7 (mot « zzaudit ») ; ZZAUDITX AUTRE n'est pas le meme mot");
        assertEquals(0, b.erreurs);
        // traces : +3 couples, +2 propositions, +1 ligne de journal ; rien d'autre (classes, liens DCI, DCI)
        assertEquals("[3, 0, 2, 1, 0, 0]", diff(avant, compte()));
        assertEquals(reluAvant, BaseJdbc.lignes(cx,
                "SELECT lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B, str_CLE_B,"
                        + " str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL, str_SOURCE, str_REF_SOURCE, str_ORIGINE,"
                        + " str_EXTRAIT, bool_ACTIF, bool_A_RELIRE, dt_SOURCE, lg_USER_ID, dt_CREATED, dt_UPDATED FROM t_interaction"
                        + " WHERE lg_INTERACTION_ID = 'ZZAUDIT-RELU'"),
                "le couple relu par l'officine n'est jamais touche (seule l'empreinte technique de la page suit)");
        assertEquals("", reprise(), "mise a jour complete : point de reprise efface");

        String c1 = couplesEnBase();
        String[] l = c1.split("\n");
        assertEquals(4, l.length, c1);
        assertTrue(l[0].startsWith("zzaudit alpha|zzaudit classe k|MAYITE|3|"), c1);
        assertTrue(l[0].contains("|true|true|zzaudit alpha|MAY-zzaudit alpha|"), c1);
        assertTrue(l[1].startsWith("zzaudit alpha|zzaudit delta|MAYITE|4|"), c1);
        assertTrue(l[2].startsWith("zzaudit alpha|zzaudit gamma|MAYITE|2|"), c1);
        assertTrue(l[3].startsWith("zzaudit alpha|zzaudit warf|MAYITE|1|"), c1);
        assertTrue(l[3].contains("|true|false|"), "relu : actif et plus a relire");

        // lecteur 1 : la vente (F1 alpha, F2 beta+gamma, F3 delta (classe K), F4 warf, F5 alpha)
        assertEquals(
                Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F2 zzaudit alpha~zzaudit gamma g2 relire MAYITE",
                        "ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit classe k g3 relire MAYITE",
                        "ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g4 relire MAYITE",
                        "ZZAUDIT-F1+ZZAUDIT-F4 zzaudit alpha~zzaudit warf g1 MAYITE"),
                lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F2", "ZZAUDIT-F3", "ZZAUDIT-F4")));
        // le second article alpha double les alertes ; deux articles de la meme DCI ne se signalent pas entre eux
        assertEquals(8, vente("ZZAUDIT-F1", "ZZAUDIT-F5", "ZZAUDIT-F2", "ZZAUDIT-F3", "ZZAUDIT-F4").length());
        assertEquals(0, vente("ZZAUDIT-F1", "ZZAUDIT-F5").length());

        // lecteur 2 : liste du menu = base, ligne par ligne
        JSONObject li = svc.lister("zzaudit", 0, "", "", "", 0, 50);
        assertEquals(4, li.getInt("total"));
        JSONArray d = li.getJSONArray("data");
        TreeMap<String, String> menu = new TreeMap<>();
        for (int i = 0; i < d.length(); i++) {
            JSONObject o = d.getJSONObject(i);
            menu.put(o.getString("cleA") + "|" + o.getString("cleB"), o.getInt("gravite") + "|" + o.getBoolean("actif")
                    + "|" + o.getBoolean("aRelire") + "|" + o.getString("source"));
        }
        TreeMap<String, String> base = new TreeMap<>();
        for (String x : l) {
            String[] c = x.split("\\|");
            base.put(c[0] + "|" + c[1], c[3] + "|" + c[5] + "|" + c[6] + "|" + c[2]);
        }
        assertEquals(base, menu, "menu = base");
        assertEquals(3, svc.lister("zzaudit", 0, "1", "", "", 0, 50).getInt("total"), "filtre a relire");
        assertEquals(1, svc.lister("zzaudit", 4, "", "", "", 0, 50).getInt("total"), "filtre gravite");
        assertEquals(2, svc.lister("zzaudit", 0, "", "", "", 1, 2).getJSONArray("data").length(), "pagination");

        // lecteur 3 : etat du menu = base
        JSONObject e = svc.etat();
        assertEquals(Integer.parseInt(BaseJdbc.q(cx, "SELECT COUNT(*) FROM t_interaction")), e.getInt("total"));
        assertEquals(
                Integer.parseInt(BaseJdbc.q(cx,
                        "SELECT COUNT(*) FROM t_interaction WHERE bool_ACTIF = 1 AND bool_A_RELIRE = 1")),
                e.getInt("aRelire"));

        // lecteur 4 : journal
        assertEquals(journalAvant + 1, Integer.parseInt(BaseJdbc.q(cx, "SELECT COUNT(*) FROM t_interaction_maj")));
        JSONObject j = svc.journal().getJSONArray("data").getJSONObject(0);
        assertEquals("MAYITE|BOUTON|TERMINEE|4|3|0|2|2|0",
                j.getString("origine") + "|" + j.getString("declencheur") + "|" + j.getString("etat") + "|"
                        + j.get("lues") + "|" + j.get("crees") + "|" + j.get("modifiees") + "|" + j.get("inchangees")
                        + "|" + j.get("propositions") + "|" + j.get("erreurs"));

        // lecteur 5 : propositions pour Gestion DCI
        List<String> p = new ArrayList<>();
        for (String[] x : svc.propositionsDci()) {
            if (x[1].startsWith("ZZAUDIT")) {
                p.add(String.join("|", x));
            }
        }
        assertEquals(Arrays.asList("ZZA7|ZZAUDIT COMPRIME|ZZAUDIT ALPHA", "ZZA6|ZZAUDIT SIROP ENFANT|ZZAUDIT ALPHA"),
                p);

        // ---- 2e mise a jour, rien n'a change chez Mayite : aucune ecriture hors journal
        String avant2 = compte();
        MiseAJourMayite.Bilan b2 = miseAJour();
        // inchanges : 4 couples de la page alpha (empreinte) + alpha~delta relu depuis la page delta (sans couple
        // propre,
        // donc sans empreinte : la page est relue, rien n'est ecrit)
        assertEquals("TERMINEE|0|0|5|0|0", b2.etat + "|" + b2.crees + "|" + b2.modifiees + "|" + b2.inchangees + "|"
                + b2.propositions + "|" + b2.erreurs);
        assertEquals(c1, couplesEnBase(), "rien de reecrit");
        assertEquals("[0, 0, 0, 1, 0, 0]", diff(avant2, compte()));

        // ---- 3e mise a jour : la page alpha ne cite plus gamma -> alpha~gamma desactive, rien d'autre
        textes.put("zzaudit alpha", ALPHA_V2);
        MiseAJourMayite.Bilan b3 = miseAJour();
        assertEquals("TERMINEE|0|1|4", b3.etat + "|" + b3.crees + "|" + b3.modifiees + "|" + b3.inchangees);
        String[] l3 = couplesEnBase().split("\n");
        assertTrue(l3[2].startsWith("zzaudit alpha|zzaudit gamma|MAYITE|2|") && l3[2].contains("|false|true|"),
                "alpha~gamma inactif : " + l3[2]);
        assertEquals(l[1].substring(0, l[1].indexOf("|MAY-")), l3[1].substring(0, l3[1].indexOf("|MAY-")));
        assertEquals(l[3].replaceAll("[0-9a-f]{64}", "E"), l3[3].replaceAll("[0-9a-f]{64}", "E"), "relu intact");
        assertEquals(3, vente("ZZAUDIT-F1", "ZZAUDIT-F2", "ZZAUDIT-F3", "ZZAUDIT-F4").length(),
                "gamma n'est plus signale");
        assertTrue(appelsSource > 0);
    }

    @Test
    void miseAJourPartielleReprendLaOuElleSestArretee() throws Exception {
        // budget de pages trop petit pour tout lire : PARTIELLE, point de reprise garde, puis la suite termine
        // et le resultat est celui d'une mise a jour faite d'un seul coup
        String id = svc.commencer(InteractionsService.MAYITE, "BOUTON", USER);
        MiseAJourMayite.Bilan b = MiseAJourMayite.executer(source(), depot(), 3, () -> {
        });
        svc.terminer(id, b);
        assertEquals("PARTIELLE", b.etat);
        assertFalse(reprise().isEmpty(), "point de reprise garde");
        int tours = 1;
        while ("PARTIELLE".equals(b.etat) && tours < 100000) {
            b = MiseAJourMayite.executer(source(), depot(), 400, () -> {
            });
            tours++;
        }
        assertEquals("TERMINEE", b.etat);
        assertEquals("", reprise());
        String morceaux = couplesEnBase().replaceAll("\\|[0-9a-f]{64}\\|[^|\\n]*\\n", "\n");
        // reference : tout effacer (empreintes comprises) et refaire d'un coup
        BaseJdbc.exec(cx, "UPDATE t_interaction SET str_EMPREINTE = NULL WHERE lg_INTERACTION_ID = 'ZZAUDIT-RELU'");
        BaseJdbc.exec(cx,
                "DELETE FROM t_interaction WHERE str_SOURCE = 'MAYITE' AND lg_INTERACTION_ID <> 'ZZAUDIT-RELU'"
                        + " AND (str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%')");
        BaseJdbc.exec(cx, "DELETE FROM t_interaction_proposition_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'");
        MiseAJourMayite.Bilan r = MiseAJourMayite.executer(source(), depot(), 1_000_000, () -> {
        });
        assertEquals("TERMINEE", r.etat);
        assertEquals(couplesEnBase().replaceAll("\\|[0-9a-f]{64}\\|[^|\\n]*\\n", "\n"), morceaux);
        assertEquals("2", BaseJdbc.q(cx,
                "SELECT COUNT(*) FROM t_interaction_proposition_dci WHERE lg_FAMILLE_ID LIKE 'ZZAUDIT%'"));
    }

    @Test
    void desactivationParLOfficineRespecteeParLaMiseAJour() throws Exception {
        miseAJour();
        String gid = BaseJdbc.q(cx, "SELECT lg_INTERACTION_ID FROM t_interaction WHERE str_SOURCE = 'MAYITE'"
                + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit gamma'");
        assertTrue(svc.marquer(gid, "actif", false, USER).getBoolean("success"));
        // la page alpha change (gravite de delta), gamma y est toujours cite
        textes.put("zzaudit alpha",
                ALPHA_V1.replace("Association contre-indiquée avec ZZAUDIT DELTA", "Prudence avec ZZAUDIT DELTA"));
        MiseAJourMayite.Bilan b = miseAJour();
        assertEquals("TERMINEE", b.etat);
        assertEquals("0",
                BaseJdbc.q(cx, "SELECT bool_ACTIF + 0 FROM t_interaction WHERE lg_INTERACTION_ID = '" + gid + "'"),
                "un couple desactive par l'officine reste desactive");
        assertEquals(
                Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit classe k g3 relire MAYITE",
                        "ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g2 relire MAYITE",
                        "ZZAUDIT-F1+ZZAUDIT-F4 zzaudit alpha~zzaudit warf g1 MAYITE"),
                lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F2", "ZZAUDIT-F3", "ZZAUDIT-F4")));
    }

    /** Contre-verification du 09/12, point 3 : le pharmacien desactive le couple pendant que Mayite le relit. */
    @Test
    void desactivationIntercaleePendantLaMiseAJourRespectee() throws Exception {
        miseAJour();
        String gid = BaseJdbc.q(cx, "SELECT lg_INTERACTION_ID FROM t_interaction WHERE str_SOURCE = 'MAYITE'"
                + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit gamma'");
        InteractionsService officine = new InteractionsService();
        officine.em = BaseJdbc.em(cx);
        boolean[] fait = { false };
        svc.em = BaseJdbc.em(cx, (sql, p) -> {
            if (!fait[0] && sql.contains("bool_A_RELIRE, str_ORIGINE") && "zzaudit gamma".equals(p.get(2))) {
                fait[0] = true; // entre la lecture du couple et sa mise a jour par Mayite
                officine.marquer(gid, "actif", false, USER);
            }
        });
        // la page alpha change la gravite de gamma : Mayite veut mettre le couple a jour
        textes.put("zzaudit alpha",
                ALPHA_V1.replace("Prudence avec ZZAUDIT GAMMA", "Association déconseillée avec ZZAUDIT GAMMA"));
        miseAJour();
        assertTrue(fait[0], "action intercalee");
        assertEquals("0|0|2",
                BaseJdbc.q(cx,
                        "SELECT CONCAT_WS('|', bool_ACTIF + 0, bool_A_RELIRE + 0, int_GRAVITE)"
                                + " FROM t_interaction WHERE lg_INTERACTION_ID = '" + gid + "'"),
                "la decision de l'officine (inactif, relu) n'est pas ecrasee par Mayite");
    }

    /** Point 5 : un couple cite par deux pages reste actif quand une seule des deux le retire. */
    @Test
    void coupleCiteParDeuxPagesResteActif() throws Exception {
        miseAJour(); // alpha~delta : CI depuis la page alpha, aussi cite par la page delta (surveillance)
        textes.put("zzaudit alpha", ALPHA_V1.replace("Association contre-indiquée avec ZZAUDIT DELTA. ", ""));
        miseAJour();
        assertEquals("1|2|zzaudit delta",
                BaseJdbc.q(cx, "SELECT CONCAT_WS('|', bool_ACTIF + 0, int_GRAVITE, str_ORIGINE)"
                        + " FROM t_interaction WHERE str_SOURCE = 'MAYITE' AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit delta'"),
                "la page delta le cite encore : actif, gravite de la page delta");
        // et si delta le retire aussi : desactive
        textes.put("zzaudit delta", "Aucune interaction connue.");
        miseAJour();
        assertEquals("0", BaseJdbc.q(cx, "SELECT bool_ACTIF + 0 FROM t_interaction WHERE str_SOURCE = 'MAYITE'"
                + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit delta'"));
    }

    /** Point 8 : article lie a une DCI desactivee : la proposition Mayite apparait dans Gestion DCI. */
    @Test
    void propositionPourArticleLieAUneDciDesactivee() throws Exception {
        BaseJdbc.exec(cx, "INSERT INTO t_dci (lg_DCI_ID, str_NAME, str_STATUT, dt_CREATED) VALUES ('ZZAUDIT-D9',"
                + " 'ZZAUDIT ANCIENNE', 'disable', NOW())");
        BaseJdbc.exec(cx,
                "INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, dt_CREATED)"
                        + " VALUES ('ZZAUDIT-F7-L', 'ZZAUDIT-F7', 'ZZAUDIT-D9', 'enable', NOW())");
        MiseAJourMayite.Bilan b = miseAJour();
        assertEquals(2, b.propositions, "F6 et F7 (DCI desactivee = sans DCI)");
        List<String> p = new ArrayList<>();
        for (String[] x : svc.propositionsDci()) {
            if (x[1].startsWith("ZZAUDIT")) {
                p.add(x[0]);
            }
        }
        assertEquals(Arrays.asList("ZZA7", "ZZA6"), p, "les deux propositions sont visibles dans Gestion DCI");
        assertTrue(svc.etat().getInt("propositionsDci") >= 2);
    }

    /**
     * Decision du 09/12 : la saisie de l'officine masque la ligne Mayite du meme couple, meme moins grave ou
     * desactivee.
     */
    @Test
    void laSaisieDeLOfficinePrimeSurMayite() throws Exception {
        miseAJour(); // alpha~delta : contre-indication (g4) tiree de Mayite
        List<String> avant = coupleAlphaDelta();
        assertEquals(Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g4 relire MAYITE"), avant);
        JSONObject r = svc.enregistrer(new JSONObject().put("libelleA", "ZZAUDIT ALPHA")
                .put("libelleB", "ZZAUDIT DELTA").put("gravite", 2).put("conseil", "Espacer les prises"), USER);
        assertTrue(r.getBoolean("success"), r.toString());
        assertEquals(Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g2 OFFICINE"), coupleAlphaDelta(),
                "moins grave, mais saisie par l'officine : elle prime");
        miseAJour(); // une nouvelle passe Mayite ne change rien
        assertEquals(Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g2 OFFICINE"),
                coupleAlphaDelta());
        assertTrue(svc.marquer(r.getString("id"), "actif", false, USER).getBoolean("success"));
        assertEquals(Arrays.asList(), coupleAlphaDelta(),
                "desactivee par l'officine : plus d'alerte, Mayite reste masque");
        assertTrue(svc.marquer(r.getString("id"), "actif", true, USER).getBoolean("success"));
        assertEquals(Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F3 zzaudit alpha~zzaudit delta g2 OFFICINE"),
                coupleAlphaDelta());
        // un autre couple Mayite, sans saisie de l'officine, reste affiche
        assertTrue(lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F2")).stream().anyMatch(x -> x.endsWith("MAYITE")));
    }

    /**
     * Contre-verification du 09/12 : une classe homonyme d'une substance (classe « ZZAUDIT ALPHA » qui contient WARF,
     * pas ALPHA) ne se confond pas avec la substance.
     */
    @Test
    void classeHomonymeDUneSubstanceDistincteALaVente() throws Exception {
        BaseJdbc.exec(cx, "INSERT INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE, str_CLE_DCI,"
                + " str_LIBELLE_DCI, str_SOURCE, dt_CREATED) VALUES ('zzaudit alpha', 'ZZAUDIT ALPHA', 'zzaudit warf',"
                + " 'ZZAUDIT WARF', 'OFFICINE', NOW())");
        JSONObject r = svc.enregistrer(new JSONObject().put("typeA", "CLASSE").put("libelleA", "ZZAUDIT ALPHA")
                .put("typeB", "DCI").put("libelleB", "ZZAUDIT GAMMA").put("gravite", 3), USER);
        assertTrue(r.getBoolean("success"), r.toString());
        assertEquals(Arrays.asList("ZZAUDIT-F4+ZZAUDIT-F2 zzaudit alpha~zzaudit gamma g3 OFFICINE"),
                officine(vente("ZZAUDIT-F4", "ZZAUDIT-F2")), "WARF est dans la classe : alerte");
        assertEquals(Arrays.asList(), officine(vente("ZZAUDIT-F1", "ZZAUDIT-F2")),
                "la substance ALPHA n'est pas la classe ALPHA : aucune alerte");
        // contre-verification du 10/12, point 6 : la ligne de classe de l'officine ne masque pas la ligne Mayite de la
        // substance homonyme
        BaseJdbc.exec(cx,
                "INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B,"
                        + " str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_SOURCE, str_ORIGINE, bool_ACTIF, bool_A_RELIRE,"
                        + " dt_CREATED) VALUES ('ZZAUDIT-HOM', 'DCI', 'zzaudit alpha', 'ZZAUDIT ALPHA', 'DCI', 'zzaudit gamma',"
                        + " 'ZZAUDIT GAMMA', 2, 'Précaution d''emploi', 'MAYITE', 'zzaudit alpha', 1, 1, NOW())");
        assertEquals(Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F2 zzaudit alpha~zzaudit gamma g2 relire MAYITE"),
                lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F2")).stream().filter(l -> l.contains("alpha~zzaudit gamma"))
                        .collect(java.util.stream.Collectors.toList()));
    }

    /** Contre-verification du 10/12, point 2 : pour la mise a jour Mayite, un nom de substance reste une substance. */
    @Test
    void dictionnaireMayitePrefereLaSubstanceALaClasseHomonyme() throws Exception {
        BaseJdbc.exec(cx, "INSERT INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE, str_CLE_DCI,"
                + " str_LIBELLE_DCI, str_SOURCE, dt_CREATED) VALUES ('zzaudit alpha', 'ZZAUDIT ALPHA', 'zzaudit warf',"
                + " 'ZZAUDIT WARF', 'FICHIER', NOW())");
        java.util.Map<String, String[]> connus = svc.connus();
        assertEquals("DCI", connus.get("zzaudit alpha")[0], "ALPHA est une DCI de t_dci");
        assertEquals("CLASSE", connus.get("zzaudit classe k")[0], "une classe sans homonyme reste une classe");
    }

    /** Contre-verification du 10/12 (2e passe), point 3 : la substance l'emporte quel que soit l'ordre des lignes. */
    @Test
    void dictionnaireMayiteSubstanceConnueParUnCoupleSeulement() throws Exception {
        // OMEGA absente de t_dci ; classe OMEGA (contient WARF) lue avant le couple qui cite la substance OMEGA
        BaseJdbc.exec(cx, "INSERT INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE, str_CLE_DCI,"
                + " str_LIBELLE_DCI, str_SOURCE, dt_CREATED) VALUES ('zzaudit omega', 'ZZAUDIT OMEGA', 'zzaudit warf',"
                + " 'ZZAUDIT WARF', 'FICHIER', NOW())");
        assertTrue(svc
                .enregistrer(new JSONObject().put("typeA", "DCI").put("libelleA", "ZZAUDIT OMEGA")
                        .put("typeB", "CLASSE").put("libelleB", "ZZAUDIT CLASSE K").put("gravite", 2), USER)
                .getBoolean("success"));
        assertEquals("DCI", svc.connus().get("zzaudit omega")[0]);
    }

    /** Point 5 : la mise a jour Mayite ne reprend pas la ligne de la classe homonyme pour la substance. */
    @Test
    void miseAJourMayiteNeReprendPasLaLigneDeLaClasseHomonyme() throws Exception {
        BaseJdbc.exec(cx,
                "INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B,"
                        + " str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_SOURCE, str_ORIGINE, bool_ACTIF, bool_A_RELIRE,"
                        + " dt_CREATED) VALUES ('ZZAUDIT-CLA', 'CLASSE', 'zzaudit alpha', 'ZZAUDIT ALPHA', 'DCI', 'zzaudit gamma',"
                        + " 'ZZAUDIT GAMMA', 2, 'Précaution d''emploi', 'MAYITE', 'zzaudit gamma', 1, 1, NOW())");
        java.util.Map<String, String[]> connus = new java.util.HashMap<>();
        connus.put("zzaudit alpha", new String[] { "DCI", "ZZAUDIT ALPHA" });
        svc.enregistrer("zzaudit gamma", "ZZAUDIT GAMMA", "REF", "EMP", util.interactions.TexteInteractions
                .lire("Contre-indiqué avec ZZAUDIT ALPHA.", java.util.Set.of("zzaudit gamma"), connus));
        // ligne de classe rattachee a la page relue, encore a relire : desactivee ; la substance a sa propre ligne
        assertEquals("CLASSE|DCI|2|0|ZZAUDIT-CLA ; DCI|DCI|4|1|nouvelle",
                BaseJdbc.q(cx, "SELECT GROUP_CONCAT(CONCAT_WS('|',"
                        + " str_TYPE_A, str_TYPE_B, int_GRAVITE, bool_ACTIF + 0, IF(lg_INTERACTION_ID = 'ZZAUDIT-CLA', lg_INTERACTION_ID, 'nouvelle'))"
                        + " ORDER BY str_TYPE_A SEPARATOR ' ; ') FROM t_interaction WHERE str_SOURCE = 'MAYITE'"
                        + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit gamma'"));
    }

    /** Points 1 et 4 : la migration V8.4.8 range une ligne ancienne (substance avant classe homonyme), rejouable. */
    @Test
    void migrationRangeLesLignesAnciennes() throws Exception {
        // etat de depart : schema V8.3.8 (ancienne unicite sans les types), pour que la migration construise vraiment
        // le nouvel index
        BaseJdbc.exec(cx, "ALTER TABLE t_interaction DROP INDEX IF EXISTS t_interaction_uk_types");
        BaseJdbc.exec(cx, "ALTER TABLE t_interaction ADD UNIQUE KEY IF NOT EXISTS t_interaction_uk"
                + " (str_CLE_A, str_CLE_B, str_SOURCE)");
        BaseJdbc.exec(cx,
                "INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B,"
                        + " str_CLE_B, str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_SOURCE, bool_ACTIF, bool_A_RELIRE, dt_CREATED)"
                        + " VALUES ('ZZAUDIT-ANC', 'DCI', 'zzaudit alpha', 'Alpha substance', 'CLASSE', 'zzaudit alpha',"
                        + " 'Alpha classe', 1, 'À prendre en compte', 'OFFICINE', 1, 0, NOW())");
        String sql = new String(java.nio.file.Files.readAllBytes(
                java.nio.file.Paths.get("src/main/resources/db/migration/V8.4.8__interactions_types_distincts.sql")),
                "UTF-8");
        for (int fois = 0; fois < 2; fois++) { // rejouable
            for (String ordre : sql.replaceAll("(?m)^--.*$", "").split(";")) {
                if (!ordre.trim().isEmpty()) {
                    BaseJdbc.exec(cx, ordre);
                }
            }
        }
        assertEquals("CLASSE|Alpha classe|DCI|Alpha substance", BaseJdbc.q(cx, "SELECT CONCAT_WS('|', str_TYPE_A,"
                + " str_LIBELLE_A, str_TYPE_B, str_LIBELLE_B) FROM t_interaction WHERE lg_INTERACTION_ID = 'ZZAUDIT-ANC'"));
        assertFalse(svc
                .enregistrer(new JSONObject().put("typeA", "DCI").put("libelleA", "ZZAUDIT ALPHA")
                        .put("typeB", "CLASSE").put("libelleB", "ZZAUDIT ALPHA").put("gravite", 3), USER)
                .getBoolean("success"), "meme couple : doublon refuse, pas de seconde ligne");
        assertEquals("1",
                BaseJdbc.q(cx, "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()"
                        + " AND TABLE_NAME = 't_interaction' AND INDEX_NAME = 't_interaction_uk_types' AND SEQ_IN_INDEX = 1"));
        assertEquals("0",
                BaseJdbc.q(cx, "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()"
                        + " AND TABLE_NAME = 't_interaction' AND INDEX_NAME = 't_interaction_uk'"));
    }

    /** Points 1 et 3 : saisie et import distinguent une classe et une substance de meme nom. */
    @Test
    void saisieEtImportDistinguentClasseEtSubstanceHomonymes() throws Exception {
        assertTrue(svc.enregistrer(new JSONObject().put("typeA", "DCI").put("libelleA", "ZZAUDIT ALPHA")
                .put("typeB", "DCI").put("libelleB", "ZZAUDIT GAMMA").put("gravite", 2), USER).getBoolean("success"));
        JSONObject r = svc.enregistrer(new JSONObject().put("typeA", "CLASSE").put("libelleA", "ZZAUDIT ALPHA")
                .put("typeB", "DCI").put("libelleB", "ZZAUDIT GAMMA").put("gravite", 4), USER);
        assertTrue(r.getBoolean("success"), "la classe ALPHA n'est pas la substance ALPHA : " + r);
        // classe ALPHA x substance ALPHA : un seul rangement, quel que soit l'ordre de saisie
        assertTrue(svc
                .enregistrer(new JSONObject().put("typeA", "DCI").put("libelleA", "ZZAUDIT ALPHA")
                        .put("typeB", "CLASSE").put("libelleB", "ZZAUDIT ALPHA").put("gravite", 1), USER)
                .getBoolean("success"));
        assertFalse(svc
                .enregistrer(new JSONObject().put("typeA", "CLASSE").put("libelleA", "ZZAUDIT ALPHA")
                        .put("typeB", "DCI").put("libelleB", "ZZAUDIT ALPHA").put("gravite", 1), USER)
                .getBoolean("success"), "meme couple saisi dans l'autre sens : doublon");
        assertEquals("CLASSE|DCI", BaseJdbc.q(cx, "SELECT CONCAT_WS('|', str_TYPE_A, str_TYPE_B) FROM t_interaction"
                + " WHERE str_SOURCE = 'OFFICINE' AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit alpha'"));
        JSONObject im = svc.importer(Arrays.asList("Substance A", "Type A", "Substance B", "Type B", "Niveau"),
                Arrays.asList(Arrays.asList("ZZAUDIT ALPHA", "DCI", "ZZAUDIT GAMMA", "DCI", "2"),
                        Arrays.asList("ZZAUDIT ALPHA", "Classe", "ZZAUDIT GAMMA", "DCI", "4")),
                "zzaudit-homonymes.csv", USER);
        assertEquals("2|0", im.get("crees") + "|" + im.get("modifiees"), im.toString());
        assertEquals("DCI|DCI|2 ; CLASSE|DCI|4",
                BaseJdbc.q(cx, "SELECT GROUP_CONCAT(CONCAT_WS('|', str_TYPE_A, str_TYPE_B,"
                        + " int_GRAVITE) ORDER BY str_TYPE_A DESC SEPARATOR ' ; ') FROM t_interaction WHERE str_SOURCE = 'FICHIER'"
                        + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit gamma'"));
    }

    private static List<String> officine(JSONArray a) {
        List<String> r = new ArrayList<>();
        for (String l : lignesVente(a)) {
            if (l.endsWith("OFFICINE")) {
                r.add(l);
            }
        }
        return r;
    }

    private List<String> coupleAlphaDelta() throws Exception {
        List<String> r = new ArrayList<>();
        for (String l : lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F3"))) {
            if (l.contains("zzaudit alpha~zzaudit delta")) {
                r.add(l);
            }
        }
        return r;
    }

    @Test
    void menuSaisieImportEtVente() throws Exception {
        String avant = compte();
        // saisie du menu : nouveau couple de l'officine (relu d'office), ordre des cles normalise
        JSONObject r = svc.enregistrer(new JSONObject().put("typeA", "DCI").put("libelleA", "ZZAUDIT WARF")
                .put("typeB", "DCI").put("libelleB", "ZZAUDIT DELTA").put("gravite", 3).put("conseil", "Surveiller"),
                USER);
        assertTrue(r.getBoolean("success"), r.toString());
        assertFalse(svc.enregistrer(
                new JSONObject().put("libelleA", "zzaudit delta").put("libelleB", "ZZAUDIT WARF").put("gravite", 2),
                USER).getBoolean("success"), "doublon de l'officine refuse");
        assertFalse(svc.enregistrer(
                new JSONObject().put("libelleA", "ZZAUDIT X").put("libelleB", "ZZAUDIT Y").put("gravite", 0), USER)
                .getBoolean("success"), "niveau obligatoire");
        assertEquals("zzaudit delta|zzaudit warf|OFFICINE|3|1|0|" + USER,
                BaseJdbc.q(cx,
                        "SELECT CONCAT_WS('|', str_CLE_A, str_CLE_B, str_SOURCE, int_GRAVITE, bool_ACTIF + 0,"
                                + " bool_A_RELIRE + 0, lg_USER_ID) FROM t_interaction WHERE lg_INTERACTION_ID = '"
                                + r.getString("id") + "'"));
        assertEquals(Arrays.asList("ZZAUDIT-F3+ZZAUDIT-F4 zzaudit delta~zzaudit warf g3 OFFICINE"),
                lignesVente(vente("ZZAUDIT-F3", "ZZAUDIT-F4")));

        // import de fichier : couples (dont une ligne illisible) puis classes
        List<String> col = Arrays.asList("Substance A", "Substance B", "Niveau", "Conseil");
        List<List<String>> lignes = Arrays.asList(
                Arrays.asList("ZZAUDIT ALPHA", "ZZAUDIT WARF", "CI", "Ne pas associer"),
                Arrays.asList("ZZAUDIT GAMMA", "ZZAUDIT DELTA", "2", ""), Arrays.asList("", "ZZAUDIT DELTA", "3", ""));
        JSONObject im = svc.importer(col, lignes, "zzaudit.csv", USER);
        assertEquals("3|2|0|0|1", im.get("lignes") + "|" + im.get("crees") + "|" + im.get("modifiees") + "|"
                + im.get("inchangees") + "|" + im.get("erreurs"));
        JSONObject im2 = svc.importer(col, lignes, "zzaudit.csv", USER);
        assertEquals("0|0|2|1",
                im2.get("crees") + "|" + im2.get("modifiees") + "|" + im2.get("inchangees") + "|" + im2.get("erreurs"),
                "reimport : inchange");
        JSONObject ic = svc.importer(Arrays.asList("Classe", "Substance"),
                Arrays.asList(Arrays.asList("ZZAUDIT CLASSE W", "ZZAUDIT WARF")), "zzaudit-classes.csv", USER);
        assertEquals(1, ic.getInt("crees"));
        // +1 saisi +2 importes ; +1 classe ; 3 lignes de journal FICHIER ; aucune proposition
        assertEquals("[3, 1, 0, 3, 0, 0]", diff(avant, compte()));
        assertEquals("3", BaseJdbc.q(cx, "SELECT COUNT(*) FROM t_interaction_maj WHERE lg_USER_ID = '" + USER
                + "' AND str_ORIGINE = 'FICHIER' AND str_ETAT = 'TERMINEE'"));

        // vente : le couple importe CI domine le couple relu g1 de memes cles ; gamma~delta par F2 et F3
        assertEquals(
                Arrays.asList("ZZAUDIT-F1+ZZAUDIT-F4 zzaudit alpha~zzaudit warf g4 FICHIER",
                        "ZZAUDIT-F3+ZZAUDIT-F2 zzaudit delta~zzaudit gamma g2 FICHIER",
                        "ZZAUDIT-F3+ZZAUDIT-F4 zzaudit delta~zzaudit warf g3 OFFICINE"),
                lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F2", "ZZAUDIT-F3", "ZZAUDIT-F4")));

        // desactivation par le menu : le couple importe disparait de la vente ; decision du 09/12 (l'officine prime),
        // la ligne Mayite du meme couple reste masquee
        String fid = BaseJdbc.q(cx, "SELECT lg_INTERACTION_ID FROM t_interaction WHERE str_SOURCE = 'FICHIER'"
                + " AND str_CLE_A = 'zzaudit alpha' AND str_CLE_B = 'zzaudit warf'");
        assertTrue(svc.marquer(fid, "actif", false, USER).getBoolean("success"));
        assertEquals(Arrays.asList(), lignesVente(vente("ZZAUDIT-F1", "ZZAUDIT-F4")));
        assertEquals(1, svc.lister("zzaudit", 0, "", "FICHIER", "0", 0, 50).getInt("total"));
        assertFalse(svc.marquer("ZZAUDIT-INCONNU", "actif", true, USER).getBoolean("success"));
    }
}
