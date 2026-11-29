package filter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Cahier des charges du 24/11, point 3 (« personne ne passe outre ») : tant que l'heure du serveur est fausse, le
 * serveur refuse toute écriture par l'API, même si la fenêtre de blocage a été retirée du navigateur. Restent permis :
 * les lectures, la connexion et la déconnexion, et les routes de l'horloge (mise à jour, trace de l'affichage).
 */
class HorlogeBlocageFilterTest {

    @Test
    void lesLecturesRestentPermises() {
        for (String m : new String[] { "GET", "HEAD", "OPTIONS", "get" }) {
            assertTrue(HorlogeBlocageFilter.permis(m, "v1/vente/add/vno"), m);
        }
    }

    @Test
    void lesRoutesDeSortieRestentPermises() {
        for (String c : new String[] { "v1/horloge/synchroniser", "/v1/horloge/affichage", "v1/user/auth",
                "v1/user/auth-badge", "v1/user/logout", "/v1/user/logout" }) {
            assertTrue(HorlogeBlocageFilter.permis("POST", c), c);
        }
    }

    @Test
    void lesEcrituresSontRefusees() {
        for (String c : new String[] { "v1/vente/add/vno", "v1/vente/add/item", "v1/reglement/reglementdiffere",
                "v1/vente/update-created-date", "v1/caisse/cloture", "v1/horlogex/synchroniser",
                "v1/user/authentifier-autre", "v1/horloge-public" }) {
            for (String m : new String[] { "POST", "PUT", "DELETE", "PATCH" }) {
                assertFalse(HorlogeBlocageFilter.permis(m, c), m + " " + c);
            }
        }
    }

    @Test
    void refusSeulementSiBloque() {
        assertNull(HorlogeBlocageFilter.refus(false, "POST", "v1/vente/add/vno"));
        assertNull(HorlogeBlocageFilter.refus(true, "GET", "v1/vente/add/vno"));
        assertNull(HorlogeBlocageFilter.refus(true, "POST", "v1/horloge/synchroniser"));
        JSONObject o = new JSONObject(HorlogeBlocageFilter.refus(true, "POST", "v1/vente/add/vno"));
        assertFalse(o.getBoolean("success"));
        assertTrue(o.getBoolean("horlogeBloquee"));
        assertTrue(o.getString("msg").contains("heure du serveur"));
        assertEquals(423, HorlogeBlocageFilter.VERROUILLE);
    }

    /**
     * Demande 73 des applications (25/11) : le « msg » parle du bouton « Mettre à jour », qui n'existe que sur le web.
     * Le refus porte aussi « msgAppli », pour les terminaux, tablettes et téléphones : sans action propre au web, sans
     * cause, écart ni nom. Le reste du corps ne change pas.
     */
    @Test
    void refusPorteUnMessagePourLesApplications() {
        String[][] ecritures = { { "POST", "v1/vente/add/vno" }, { "PUT", "v1/reserve/mouvement" },
                { "DELETE", "v1/vente/item/1" }, { "PATCH", "v1/pointage/arrivee" } };
        for (String[] e : ecritures) {
            JSONObject o = new JSONObject(HorlogeBlocageFilter.refus(true, e[0], e[1]));
            String d = e[0] + " " + e[1];
            assertEquals(4, o.length(), d + " : success, horlogeBloquee, msg, msgAppli et rien d'autre");
            assertFalse(o.getBoolean("success"), d);
            assertTrue(o.getBoolean("horlogeBloquee"), d);
            assertEquals(
                    "Opération refusée : l'heure du serveur est fausse. Faites « Mettre à jour » ou appelez "
                            + "l'administrateur pour remettre l'heure dans Windows.",
                    o.getString("msg"), d + " : msg inchangé");
            String appli = o.getString("msgAppli");
            assertEquals(
                    "Opération refusée : l'heure du serveur Prestige est fausse. Demandez à l'administrateur de la "
                            + "remettre à l'heure.",
                    appli, d);
            for (String web : new String[] { "Mettre à jour", "fenêtre", "menu", "Windows", "écart", "minute" }) {
                assertFalse(appli.toLowerCase().contains(web.toLowerCase()), d + " : « " + web + " »");
            }
        }
        /* lectures, connexion, déconnexion et horloge : toujours permises, aucun corps */
        for (String[] e : new String[][] { { "GET", "v1/vente/add/vno" }, { "POST", "v1/user/auth" },
                { "POST", "v1/user/auth-badge" }, { "POST", "v1/user/logout" }, { "POST", "v1/horloge/synchroniser" },
                { "POST", "/v1/horloge/affichage" } }) {
            assertNull(HorlogeBlocageFilter.refus(true, e[0], e[1]), e[0] + " " + e[1]);
        }
    }
}
