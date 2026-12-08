package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.ApplicationEvent;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.Random;
import java.util.Set;
import job.PoolReparation;
import org.junit.jupiter.api.Test;

/**
 * Journal du support de capitale, 07/12 (defaut B) : les incidents du pool (« Reparation automatique du pool echouee »,
 * « MariaDB ne repond pas ») arrivaient dans le journal sans le poste, sans detail lisible depuis le serveur, et a
 * l'heure ou ils etaient publies (11:14 pour des echecs commences a 07:2x). Les incidents de plusieurs caisses se
 * fondaient en une seule ligne (code « pool-repare-&lt;date&gt; » sans le poste).
 * <p>
 * Regles verifiees sur des milliers d'incidents tires au hasard (graine fixe) : un incident porte le nom du poste qui
 * l'a constate (colonne Utilisateur du journal, comme les evenements des caisses) ; son detail est garde en base, mot
 * pour mot ; le detail publie dit quand et sur quel poste il a ete constate ; deux postes, le meme jour, donnent deux
 * codes differents, un meme poste le meme jour un seul code.
 */
class SupportIncidentServeurCoherenceTest {

    static final String[] POSTES = { "CAISSE3", "CAISSE4", "SERVEURHP", "PC-OFFICINE", "CAISSE5" };
    static final String[] TYPES = { "pool-repare", "base-injoignable", "pool-irreparable" };

    @Test
    void incidentDeCaisse4() {
        LocalDateTime constate = LocalDateTime.of(2026, 12, 7, 7, 24, 31);
        String detail = PoolReparation.detailConstate(
                "MariaDB repondait sur 127.0.0.1:3306 mais le pool refusait de servir depuis 2 minutes. Vidage du pool : fait.",
                "CAISSE4", constate);
        String code = PoolReparation.codeIncident("pool-repare", "CAISSE4", constate.toLocalDate());
        ApplicationEvent e = SupportEventServiceImpl.evenementServeur("sig", code, "ERROR",
                "Reparation automatique du pool echouee", detail, "CAISSE4", LocalDateTime.of(2026, 12, 7, 11, 14));
        assertTrue(e.getUtilisateur().contains("CAISSE4"), "poste absent : " + e.getUtilisateur());
        assertNotNull(e.getStackExtrait(), "detail absent de la base");
        assertTrue(e.getStackExtrait().contains("Vidage du pool : fait."), e.getStackExtrait());
        assertTrue(e.getStackExtrait().contains("07/12/2026 07:24:31"),
                "heure constatee absente : " + e.getStackExtrait());
        assertTrue(code.contains("CAISSE4"), code);
    }

    @Test
    void deuxCaissesLeMemeJourDonnentDeuxLignes() {
        LocalDate j = LocalDate.of(2026, 12, 7);
        assertNotEquals(PoolReparation.codeIncident("pool-repare", "CAISSE3", j),
                PoolReparation.codeIncident("pool-repare", "CAISSE4", j));
        assertEquals(PoolReparation.codeIncident("pool-repare", "CAISSE4", j),
                PoolReparation.codeIncident("pool-repare", "CAISSE4", j));
    }

    @Test
    void reglesSurDesMilliersDIncidents() {
        Random r = new Random(20261207L);
        Set<String> codes = new HashSet<>();
        Set<String> attendus = new HashSet<>();
        for (int n = 0; n < 5_000; n++) {
            String poste = POSTES[r.nextInt(POSTES.length)];
            String type = TYPES[r.nextInt(TYPES.length)];
            LocalDate jour = LocalDate.of(2026, 12, 1 + r.nextInt(7));
            LocalDateTime quand = jour.atTime(r.nextInt(24), r.nextInt(60), r.nextInt(60));
            StringBuilder brut = new StringBuilder("Hote 127.0.0.1, port 3306. ");
            int l = r.nextInt(400);
            for (int i = 0; i < l; i++) {
                brut.append("é à ç 😀\r\n x".charAt(r.nextInt(12)));
            }
            String detail = PoolReparation.detailConstate(brut.toString(), poste, quand);
            String code = PoolReparation.codeIncident(type, poste, jour);
            codes.add(code);
            attendus.add(type + "|" + poste + "|" + jour);
            ApplicationEvent e = SupportEventServiceImpl.evenementServeur("s" + n, code,
                    r.nextBoolean() ? "ERROR" : "FATAL", "Incident", detail, poste, quand.plusMinutes(r.nextInt(300)));
            /* le poste est lisible dans le journal, le detail est garde en base mot pour mot */
            assertTrue(e.getUtilisateur().contains(poste), e.getUtilisateur());
            assertNotNull(e.getStackExtrait());
            assertTrue(e.getStackExtrait().contains(brut.toString()), "detail tronque ou absent, incident " + n);
            /* le detail dit quand et ou l'incident a ete constate (et non quand il a ete publie) */
            assertTrue(
                    detail.contains(quand.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss"))),
                    detail);
            assertTrue(detail.contains(poste), detail);
            assertTrue(code.length() <= 240, code);
        }
        /* un code par (type, poste, jour) : ni fusion de deux postes, ni doublon pour un meme poste */
        assertEquals(attendus.size(), codes.size());
    }
}
