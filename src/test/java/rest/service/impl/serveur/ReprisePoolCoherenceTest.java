package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.List;
import java.util.Random;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import rest.service.impl.serveur.ApplicationPayara.Commande;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * J30-2 (capitale, 30/11) : le conseil « reprise du pool » (fail-all-connections, 6 essais toutes les 10 s) figeait les
 * caisses. Payara fait ses essais de creation de connexion PENDANT la requete de la caissiere.
 *
 * Banc du 01/12 (domain3, base coupee par un relais) :
 * <ul>
 * <li>6 essais x 10 s, fail-all : une requete figee 150 s (189 tentatives), deux requetes 100 et 120 s ;</li>
 * <li>defaut de Payara (0 essai, fail-all desactive) : echec en 9 ms, reprise en 77 ms au retour de la base ; Payara
 * demarre avant la base : connexion 3,5 s apres son retour, sans redemarrage ;</li>
 * <li>2 essais x 2 s : 4 s par requete, et le demarrage sans base depasse 10 min.</li>
 * </ul>
 * Regles : le conseil est le defaut de Payara ; le reglage n'est correct que sans essai et sans fail-all ; la commande
 * proposee remet les deux, et l'ecran est autorise a l'appliquer ; le gel annonce = essais x intervalle. Cas varies : 3
 * 000 reglages tires au hasard (graine fixe).
 */
class ReprisePoolCoherenceTest {

    private static String domaine(Boolean toutJeter, Integer essais, Integer intervalle) {
        StringBuilder attributs = new StringBuilder();
        if (toutJeter != null) {
            attributs.append(" fail-all-connections=\"").append(toutJeter).append('"');
        }
        if (essais != null) {
            attributs.append(" connection-creation-retry-attempts=\"").append(essais).append('"');
        }
        if (intervalle != null) {
            attributs.append(" connection-creation-retry-interval-in-seconds=\"").append(intervalle).append('"');
        }
        return ConfigPayaraTest.DOMAIN.replace("name=\"laborex_pool\" res-type",
                "name=\"laborex_pool\"" + attributs + " res-type");
    }

    private static Reglage reprise(String xml) {
        ConfigPayara c = ConfigPayara.lire(xml);
        List<Reglage> l = c.comparer(Arrays.asList("-Xmx2g"), 3 * ReglagesServeur.GO, false, false, "D:/d", "D:/l");
        return l.stream().filter(x -> x.cle.equals("pool-reprise")).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("Reglage de la capitale (fail-all, 6 essais x 10 s) : a ajuster, gel de 60 s annonce")
    void reglageCapitale() {
        Reglage r = reprise(domaine(true, 6, 10));
        assertEquals(Niveau.A_AJUSTER, r.niveau);
        assertTrue(r.actuel.contains("6 essais") && r.actuel.contains("60 s"), r.actuel);
        assertTrue(r.ligne.contains("fail-all-connections=false"), r.ligne);
        assertTrue(r.ligne.contains("connection-creation-retry-attempts=0"), r.ligne);
    }

    @Test
    @DisplayName("Defaut de Payara (attributs absents) : correct, aucune commande")
    void defautPayara() {
        Reglage r = reprise(domaine(null, null, null));
        assertEquals(Niveau.OK, r.niveau, r.actuel);
        assertTrue(ApplicationPayara.commandes(Arrays.asList(r), null).isEmpty());
    }

    @Test
    @DisplayName("Les commandes proposees sont admises par la liste fermee de l'ecran")
    void commandesAdmises() {
        Reglage r = reprise(domaine(true, 6, 10));
        List<Commande> l = ApplicationPayara.commandes(Arrays.asList(r), null);
        assertEquals(2, l.size(), "fail-all-connections et nombre d'essais");
        l.forEach(c -> assertTrue(ApplicationPayara.autorisee(c.arguments), c.arguments.toString()));
        assertFalse(ApplicationPayara.autorisee(
                Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.fail-all-connections=maybe")));
    }

    @Test
    @DisplayName("3 000 reglages au hasard : correct si et seulement si 0 essai et fail-all desactive ; gel = essais x intervalle")
    void casAuHasard() {
        Random alea = new Random(30_02L);
        int ok = 0;
        int aAjuster = 0;
        for (int i = 0; i < 3000; i++) {
            Boolean toutJeter = alea.nextInt(3) == 0 ? null : alea.nextBoolean();
            Integer essais = alea.nextInt(3) == 0 ? null : alea.nextInt(3) == 0 ? 0 : 1 + alea.nextInt(10);
            Integer intervalle = alea.nextInt(3) == 0 ? null : 1 + alea.nextInt(30);
            Reglage r = reprise(domaine(toutJeter, essais, intervalle));
            int n = essais == null ? 0 : essais;
            int s = intervalle == null ? 10 : intervalle;
            boolean correct = !Boolean.TRUE.equals(toutJeter) && n == 0;
            String cas = "cas " + i + " " + toutJeter + "/" + essais + "/" + intervalle + " -> " + r.actuel;
            assertEquals(correct ? Niveau.OK : Niveau.A_AJUSTER, r.niveau, cas);
            if (n > 0) {
                assertTrue(r.actuel.contains(n + " essai") && r.actuel.contains((n * s) + " s"), cas);
            }
            if (correct) {
                ok++;
            } else {
                aAjuster++;
                ApplicationPayara.commandes(Arrays.asList(r), null)
                        .forEach(c -> assertTrue(ApplicationPayara.autorisee(c.arguments), cas + " " + c.arguments));
            }
        }
        assertTrue(ok > 300 && aAjuster > 300, ok + " / " + aAjuster);
    }
}
