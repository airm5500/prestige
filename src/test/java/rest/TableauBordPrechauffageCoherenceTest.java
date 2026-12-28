package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import dal.TEmplacement;
import dal.TUser;
import rest.service.TableauBordService;

/**
 * Premiere connexion apres un demarrage (14/12) : les cartes de la premiere page du tableau de bord sont lues d'avance
 * au demarrage (TableauBordRessource.prechauffer), sous les MEMES cles de cache que les demandes de l'ecran.
 *
 * <p>
 * Rapprochement : apres la lecture d'avance, chaque demande de l'ecran (reglages par defaut, emplacement principal)
 * rend exactement le corps lu d'avance, sans nouvelle lecture en base ; une demande d'un autre emplacement, d'autres
 * reglages ou « Actualiser » relit. Coherence : une carte en echec n'est pas gardee (l'ecran la relit), une lecture qui
 * leve n'empeche pas les suivantes, et la lecture d'avance ne fait que lire (le service factice refuse toute methode
 * qui ne soit pas une lecture de carte). Jeux varies : montants tires au hasard (graine fixe), emplacements 1 et 2,
 * echec de chaque carte tour a tour.
 */
public class TableauBordPrechauffageCoherenceTest {

    /** Lectures de carte permises au service factice (toutes des SELECT dans TableauBordServiceImpl). */
    private static final Set<String> LECTURES = new java.util.HashSet<>(
            Arrays.asList("tuiles", "evolution", "empreinteVentesCloses", "valorisation", "alertes", "produitsCrees",
                    "encaissements", "mouvements", "caSemaine", "parametre"));

    private final List<String> lus = new ArrayList<>();
    private final Random hasard = new Random(1412);
    private String enEchec;
    private String leve;

    private TableauBordService service() {
        return (TableauBordService) Proxy.newProxyInstance(TableauBordService.class.getClassLoader(),
                new Class<?>[] { TableauBordService.class }, (p, m, args) -> {
                    if (!LECTURES.contains(m.getName())) {
                        throw new AssertionError("methode non prevue par la lecture d'avance : " + m.getName());
                    }
                    if ("parametre".equals(m.getName())) {
                        return args[1];
                    }
                    String cle = m.getName() + Arrays.toString(args);
                    lus.add(cle);
                    if (m.getName().equals(leve)) {
                        throw new IllegalStateException("base injoignable");
                    }
                    if ("evolution".equals(m.getName())) {
                        JSONArray a = new JSONArray(), b = new JSONArray();
                        for (int i = 0; i < 12; i++) {
                            a.put(hasard.nextInt(1_000_000));
                            b.put(hasard.nextInt(1_000_000));
                        }
                        return new JSONObject().put("annee", args[0]).put("mois", a).put("precedente", b);
                    }
                    JSONObject o = new JSONObject().put("lu", cle).put("montant", hasard.nextInt(10_000_000));
                    return m.getName().equals(enEchec) ? o.put("erreur", true) : o;
                });
    }

    private static final class Evenements extends rest.service.impl.AlertesEvenementsService {
        final List<String> lus = new ArrayList<>();

        @Override
        public JSONObject compteurs(int jours, int seuil, Set<String> decochees) {
            lus.add(jours + "|" + seuil + "|" + decochees);
            return new JSONObject().put("retours", lus.size()).put("annulees", 0);
        }
    }

    /** Alerte « BL TVA incoherente » (28/12) : lue par la carte des alertes, gardee comme elle. */
    private static final class ControleTva extends rest.service.impl.ControleTvaBlService {
        int lectures;

        @Override
        public JSONObject alerte(String emplacementId) {
            lectures++;
            return new JSONObject().put("success", true).put("actif", true).put("jours", 30).put("nombre", 3);
        }
    }

    private static final ControleTva CONTROLE_TVA = new ControleTva();

    private static final class Privileges extends rest.service.impl.PrivilegesEnBase {
        @Override
        public boolean voitSuggestionsReserve(HttpServletRequest requete) {
            return true;
        }
    }

    private static TableauBordRessource ressource(TableauBordService service, Evenements ev, String emplacement)
            throws Exception {
        TableauBordRessource r = new TableauBordRessource();
        TUser u = new TUser();
        TEmplacement e = new TEmplacement();
        e.setLgEMPLACEMENTID(emplacement);
        u.setLgEMPLACEMENTID(e);
        HttpSession session = (HttpSession) Proxy.newProxyInstance(HttpSession.class.getClassLoader(),
                new Class<?>[] { HttpSession.class }, (p, m, args) -> "getAttribute".equals(m.getName()) ? u : null);
        HttpServletRequest requete = (HttpServletRequest) Proxy.newProxyInstance(
                HttpServletRequest.class.getClassLoader(), new Class<?>[] { HttpServletRequest.class },
                (p, m, args) -> "getSession".equals(m.getName()) ? session : null);
        poser(r, "service", service);
        poser(r, "servletRequest", requete);
        poser(r, "evenements", ev);
        poser(r, "controleTvaBl", CONTROLE_TVA);
        poser(r, "privilegesEnBase", new Privileges());
        return r;
    }

    private static void poser(Object o, String champ, Object valeur) throws Exception {
        Field f = TableauBordRessource.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(o, valeur);
    }

    @SuppressWarnings("unchecked")
    @BeforeEach
    @AfterEach
    void viderCache() throws Exception {
        Field f = TableauBordRessource.class.getDeclaredField("CACHE");
        f.setAccessible(true);
        ((Map<String, Object[]>) f.get(null)).clear();
        TableauBordRessource.horloge = Clock.systemDefaultZone();
    }

    @BeforeEach
    void reponses() {
        ReponsesSansServeur.installer();
    }

    @AfterEach
    void sansReponses() {
        javax.ws.rs.ext.RuntimeDelegate.setInstance(null);
    }

    /** Les demandes de la premiere page, comme l'ecran les envoie avec ses reglages par defaut. */
    private static List<String> demandesDeLEcran(TableauBordRessource r) {
        String j = LocalDate.now().toString();
        return Arrays.asList((String) r.tuiles(j, "saisie", 7, 0).getEntity(),
                (String) r.evolution(null, 0).getEntity(), (String) r.valorisation(0).getEntity(),
                (String) r.alertes(6, 7, 7, 2, 30, 30, 7, 3, "", 0).getEntity(),
                (String) r.encaissements(j, 0).getEntity(), (String) r.mouvements(j, 0).getEntity(),
                (String) r.caSemaine(j, j, 0).getEntity());
    }

    @Test
    void lesDemandesDeLEcranRendentLesCartesLuesDAvanceSansRelire() throws Exception {
        for (int tour = 0; tour < 20; tour++) {
            viderCache();
            lus.clear();
            TableauBordService s = service();
            Evenements ev = new Evenements();
            List<String> lues = TableauBordRessource.prechauffer(s, ev, "1");
            assertEquals(Arrays.asList("tuiles", "evolution", "valorisation", "alertes", "alertes-evenements",
                    "alertes-crees", "encaissements", "mouvements", "ca-semaine"), lues);
            int lecturesAvance = lus.size();
            int evenementsAvance = ev.lus.size();
            assertTrue(lecturesAvance >= 9, "lectures d'avance : " + lus);
            int tvaAvant = CONTROLE_TVA.lectures;
            List<String> premiere = demandesDeLEcran(ressource(s, ev, "1"));
            assertEquals(lecturesAvance, lus.size(),
                    "aucune lecture de plus : " + lus.subList(lecturesAvance, lus.size()));
            assertEquals(evenementsAvance, ev.lus.size());
            /* rapprochement : memes corps a la seconde demande (deja en cache des deux cotes) */
            assertEquals(premiere, demandesDeLEcran(ressource(s, ev, "1")));
            assertEquals(tvaAvant + 1, CONTROLE_TVA.lectures, "alerte TVA lue une fois, puis gardee");
            assertEquals(3, new JSONObject(premiere.get(3)).getJSONObject("tvaBl").getInt("nombre"));
            for (String corps : premiere) {
                assertTrue(new JSONObject(corps).optBoolean("success"), corps);
            }
        }
    }

    @Test
    void autreEmplacementAutresReglagesOuActualiserRelisent() throws Exception {
        TableauBordService s = service();
        Evenements ev = new Evenements();
        TableauBordRessource.prechauffer(s, ev, "1");
        String j = LocalDate.now().toString();
        int n = lus.size();
        TableauBordRessource autre = ressource(s, ev, "2");
        autre.tuiles(j, "saisie", 7, 0);
        autre.valorisation(0);
        assertEquals(n + 2, lus.size(), "emplacement 2 : tuiles et valorisation relues");
        TableauBordRessource principal = ressource(s, ev, "1");
        principal.tuiles(j, "bl", 7, 0);
        principal.tuiles(j, "saisie", 14, 0);
        assertEquals(n + 4, lus.size(), "autres reglages : relus");
        principal.mouvements(j, 1);
        assertEquals(n + 5, lus.size(), "Actualiser : relu");
    }

    @Test
    void uneCarteEnEchecNEstPasGardeeEtLesAutresLeSont() throws Exception {
        for (String carte : new String[] { "tuiles", "valorisation", "alertes", "encaissements", "mouvements",
                "caSemaine" }) {
            viderCache();
            lus.clear();
            enEchec = carte;
            TableauBordService s = service();
            Evenements ev = new Evenements();
            List<String> lues = TableauBordRessource.prechauffer(s, ev, "1");
            assertEquals(8, lues.size(), carte + " : " + lues);
            int n = lus.size();
            enEchec = null;
            demandesDeLEcran(ressource(s, ev, "1"));
            /* seule la carte en echec est relue par l'ecran (alertes : sa partie « alertes » seulement) */
            assertEquals(n + 1, lus.size(), carte + " : " + lus.subList(n, lus.size()));
            assertTrue(lus.get(n).startsWith(carte), lus.get(n));
        }
    }

    @Test
    void uneLectureQuiLeveNEmpechePasLesSuivantes() throws Exception {
        leve = "valorisation";
        List<String> lues = TableauBordRessource.prechauffer(service(), new Evenements(), "1");
        leve = null;
        assertEquals(8, lues.size(), lues.toString());
        assertTrue(!lues.contains("valorisation") && lues.contains("ca-semaine"), lues.toString());
    }

    @Test
    void sansServiceDesEvenementsLesAutresCartesSontLues() throws Exception {
        List<String> lues = TableauBordRessource.prechauffer(service(), null, "1");
        assertEquals(8, lues.size(), lues.toString());
        assertTrue(!lues.contains("alertes-evenements"), lues.toString());
    }
}
