package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.sql.SQLException;
import java.sql.SQLNonTransientConnectionException;
import java.sql.SQLSyntaxErrorException;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.function.Supplier;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import rest.service.dto.SupportEventDTO;

/**
 * Journaux des postes de capitale, 08/12 (defaut G) : pendant que CAISSE6 n'avait plus de base (06/12 13:57 -> 07/12
 * 11:13), son server.log a grossi d'environ 6 Mo par heure. Le support, qui ne pouvait pas ecrire l'erreur en base,
 * journalisait a chaque essai une ligne GRAVE avec la pile entiere, deux fois (« getParameterValue », puis « record »)
 * : 170 piles par heure, un tiers du journal. Les premieres minutes de l'incident etaient noyees.
 * <p>
 * Regles, sur des milliers d'echecs tires au hasard (graine fixe), par le vrai service et une base qui refuse :
 * <ul>
 * <li>base injoignable : aucune pile ; au plus une ligne courte par endroit et par minute, qui dit « base injoignable »
 * ;</li>
 * <li>toute autre erreur (requete fausse, champ inconnu) : la ligne GRAVE avec sa pile, a chaque fois, comme avant
 * ;</li>
 * <li>le service ne leve jamais d'exception.</li>
 * </ul>
 */
class SupportJournalBaseCoupeeTest {

    private final List<LogRecord> lignes = new ArrayList<>();
    private final Logger log = Logger.getLogger(SupportEventServiceImpl.class.getName());
    private final Handler capteur = new Handler() {
        @Override
        public void publish(LogRecord r) {
            lignes.add(r);
        }

        @Override
        public void flush() {
        }

        @Override
        public void close() {
        }
    };
    private boolean parent;

    @BeforeEach
    void capter() {
        parent = log.getUseParentHandlers();
        log.setUseParentHandlers(false);
        log.addHandler(capteur);
    }

    @AfterEach
    void rendre() {
        log.removeHandler(capteur);
        log.setUseParentHandlers(parent);
    }

    /** Coupures telles que les journaux de capitale les montrent. */
    static final List<Supplier<RuntimeException>> COUPURES = List.of(
            () -> new PersistenceException(
                    "org.hibernate.exception.JDBCConnectionException: Unable to acquire JDBC" + " Connection",
                    new org.hibernate.exception.JDBCConnectionException("Unable to acquire JDBC" + " Connection",
                            new SQLException("Error in allocating a connection. Cause: Connection"
                                    + " could not be allocated because: Communications link failure"))),
            () -> new PersistenceException(new SQLNonTransientConnectionException(
                    "Could not create connection to database server. Attempted reconnect 3 times. Giving up.")),
            () -> new RuntimeException("Erreur de connexion",
                    new java.net.ConnectException("Connection refused: connect")),
            () -> new PersistenceException("Exception [EclipseLink-4002]",
                    new SQLException(
                            "Socket fail to connect to host:address=(host=192.168.1.81)(port=3306)(type=primary)."
                                    + " connect timed out")));

    /** Erreurs qui ne disent rien du reseau : elles gardent leur pile. */
    static final List<Supplier<RuntimeException>> AUTRES = List.of(
            () -> new IllegalStateException("parametre illisible"),
            () -> new PersistenceException(new SQLSyntaxErrorException("Unknown column 'x' in 'field list'")));

    private static SupportEventServiceImpl service(Supplier<RuntimeException> erreur) throws Exception {
        SupportEventServiceImpl s = new SupportEventServiceImpl();
        EntityManager em = (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                    if (m.getDeclaringClass() == Object.class) {
                        return m.getName().equals("hashCode") ? 0 : m.getName().equals("equals") ? p == a[0] : "em";
                    }
                    throw erreur.get();
                });
        Field f = SupportEventServiceImpl.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em);
        return s;
    }

    private static SupportEventDTO evenement(int n) {
        SupportEventDTO dto = new SupportEventDTO();
        dto.setType("JAVA");
        dto.setNiveau("ERROR");
        dto.setModule("BLOCAGE");
        dto.setMessageCourt("Requete bloquee n " + n);
        return dto;
    }

    @Test
    void uneHeureSansBaseNeDonneNiPileNiInondation() throws Exception {
        Random r = new Random(20261208L);
        int appels = 0;
        for (int n = 0; n < 3000; n++) {
            SupportEventServiceImpl s = service(COUPURES.get(r.nextInt(COUPURES.size())));
            if (r.nextBoolean()) {
                assertNull(s.getParameter("SUPPORT_STORAGE_DIR"));
            } else {
                s.record(evenement(n), "CAISSE6");
            }
            appels++;
        }
        long piles = lignes.stream().filter(l -> l.getThrown() != null).count();
        assertEquals(0, piles, "piles ecrites pour " + appels + " echecs de connexion");
        /* l'essai dure moins d'une minute : une ligne au plus par endroit (lecture d'un parametre, ecriture) */
        assertTrue(lignes.size() <= 2, lignes.size() + " lignes pour " + appels + " echecs");
        assertTrue(lignes.size() >= 1, "la coupure doit rester visible dans le journal");
        for (LogRecord l : lignes) {
            assertTrue(l.getMessage().contains("base injoignable"), l.getMessage());
            assertTrue(l.getMessage().length() < 400, l.getMessage());
            assertTrue(l.getLevel().intValue() < Level.SEVERE.intValue(), l.getLevel() + " " + l.getMessage());
        }
    }

    @Test
    void lesAutresErreursGardentLeurPile() throws Exception {
        Random r = new Random(7L);
        int erreurs = 0;
        for (int n = 0; n < 200; n++) {
            SupportEventServiceImpl s = service(AUTRES.get(r.nextInt(AUTRES.size())));
            if (r.nextBoolean()) {
                s.getParameter("SUPPORT_STORAGE_DIR");
            } else {
                s.record(evenement(n), "CAISSE3");
            }
            erreurs++;
        }
        long graves = lignes.stream().filter(l -> l.getLevel() == Level.SEVERE && l.getThrown() != null).count();
        assertEquals(erreurs, graves, "une ligne GRAVE avec sa pile par erreur, comme avant");
    }

    /**
     * Retour de Codex (point 8) : les incidents du serveur ont des codes horodates (« crash-CAISSE6-20261207070000 », «
     * preflight-RM-POOL »...). Pendant la coupure, chaque code distinct ouvrait sa propre ligne et sa propre entree en
     * memoire : une ligne par minute au plus pour l'endroit, quel que soit le code.
     */
    @Test
    void incidentsDuServeurAuxCodesVariesUneLigneParMinute() throws Exception {
        Random r = new Random(20261209L);
        for (int n = 0; n < 500; n++) {
            SupportEventServiceImpl s = service(COUPURES.get(r.nextInt(COUPURES.size())));
            String code = r.nextBoolean() ? "crash-CAISSE" + (1 + r.nextInt(6)) + "-2026120" + r.nextInt(10) + n
                    : "preflight-CAISSE" + r.nextInt(6) + "-POOL" + n;
            s.recordServerIncident(code, "ERROR", "Incident " + n, "detail " + n);
        }
        long incidents = lignes.stream().filter(l -> l.getMessage().startsWith("recordServerIncident")).count();
        assertEquals(0, lignes.stream().filter(l -> l.getThrown() != null).count(), "piles");
        assertTrue(incidents == 1,
                incidents + " lignes « recordServerIncident » en moins d'une minute pour 500 echecs");
    }
}
