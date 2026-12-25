package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.function.IntPredicate;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import javax.persistence.Query;
import org.junit.jupiter.api.Test;

/**
 * Tenena, 21/12/2026 : MariaDB demarree 29 minutes apres Payara. Le calcul d'avance du Pilotage essayait 37 mois x 8
 * grandeurs, une pile a chaque echec, et enregistrait avec des zeros un mois dont une grandeur avait echoue. Regles :
 * une panne de connexion arrete tout au premier echec, et un mois n'est enregistre que si aucune grandeur n'a manque
 * par panne de connexion.
 */
class PilotageSansBaseTest {

    /** Base simulee : chaque requete recoit un numero ; panne(numero) vrai = connexion refusee. */
    private static final class Base {
        final List<String> lectures = new ArrayList<>();
        final List<String> ecritures = new ArrayList<>();
        final IntPredicate panne;
        final RuntimeException erreur;

        Base(IntPredicate panne, RuntimeException erreur) {
            this.panne = panne;
            this.erreur = erreur;
        }

        EntityManager em() {
            return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                        if (!"createNativeQuery".equals(m.getName())) {
                            throw new UnsupportedOperationException(m.getName());
                        }
                        return requete((String) a[0]);
                    });
        }

        private Query requete(String sql) {
            return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                    (p, m, a) -> {
                        switch (m.getName()) {
                        case "getResultList":
                            lectures.add(sql);
                            if (panne.test(lectures.size())) {
                                throw erreur;
                            }
                            return new ArrayList<>();
                        case "executeUpdate":
                            ecritures.add(sql);
                            return 1;
                        default:
                            return p;
                        }
                    });
        }

        long moisEnregistres() {
            return ecritures.stream().filter(s -> s.startsWith("INSERT INTO pilotage_agregat_mensuel ")).count();
        }
    }

    private static RuntimeException refus() {
        return new PersistenceException("Unable to acquire JDBC Connection",
                new java.net.ConnectException("Connection refused: connect"));
    }

    private static PilotageAgregats service(Base b) throws Exception {
        /* une transaction par mois, comme le conteneur : annulee, elle retire toutes ses ecritures */
        boolean[] annulee = { false };
        PilotageAgregats s = new PilotageAgregats() {
            @Override
            public Agregat calculerEtEnregistrer(String mois) {
                int avant = b.ecritures.size();
                annulee[0] = false;
                Agregat a = super.calculerEtEnregistrer(mois);
                if (annulee[0]) {
                    b.ecritures.subList(avant, b.ecritures.size()).clear();
                }
                return a;
            }
        };
        Object contexte = Proxy.newProxyInstance(PilotageSansBaseTest.class.getClassLoader(),
                new Class<?>[] { javax.ejb.SessionContext.class }, (p, m, a) -> {
                    annulee[0] |= "setRollbackOnly".equals(m.getName());
                    return null;
                });
        poser(s, "em", b.em());
        poser(s, "moiMeme", s);
        try {
            poser(s, "contexte", contexte);
        } catch (NoSuchFieldException absent) {
            /* ancien code : pas d'annulation */
        }
        return s;
    }

    private static void poser(PilotageAgregats s, String champ, Object valeur) throws Exception {
        Field f = PilotageAgregats.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(s, valeur);
    }

    private static List<LogRecord> journal(Runnable r) {
        List<LogRecord> lignes = new ArrayList<>();
        Handler h = new Handler() {
            @Override
            public void publish(LogRecord x) {
                lignes.add(x);
            }

            @Override
            public void flush() {
            }

            @Override
            public void close() {
            }
        };
        Logger l = Logger.getLogger(PilotageAgregats.class.getName());
        l.addHandler(h);
        try {
            r.run();
        } finally {
            l.removeHandler(h);
        }
        return lignes;
    }

    @Test
    void baseAbsenteLeCalculDAvanceSArreteAuPremierEchec() throws Exception {
        Base b = new Base(n -> true, refus());
        PilotageAgregats s = service(b);
        List<LogRecord> lignes = journal(() -> assertEquals(0, s.prechauffer()));
        assertEquals(1, b.lectures.size(), "une seule tentative (avant : 1 + 37 x 8)");
        assertEquals(0, b.ecritures.size());
        assertTrue(lignes.size() <= 1, lignes.size() + " lignes de journal");
        assertTrue(lignes.stream().allMatch(x -> x.getThrown() == null), "aucune pile");
    }

    @Test
    void unMoisDontUneGrandeurAManqueParPanneNEstJamaisEnregistre() throws Exception {
        for (int k = 1; k <= 8; k++) {
            int rang = k;
            Base b = new Base(n -> n == rang, refus());
            assertNull(service(b).calculerEtEnregistrer("2023-09"), "grandeur " + k);
            assertEquals(0, b.ecritures.size(), "grandeur " + k + " : rien en base");
        }
        Base saine = new Base(n -> false, refus());
        assertNotNull(service(saine).calculerEtEnregistrer("2023-09"));
        assertEquals(1, saine.moisEnregistres(), "base presente : le mois est enregistre");
    }

    @Test
    void laBaseTombeOuRevientAuHasard() throws Exception {
        Random r = new Random(20261221L);
        for (int i = 0; i < 2000; i++) {
            int debut = 1 + r.nextInt(320), duree = 1 + r.nextInt(30);
            Base b = new Base(n -> n >= debut && n < debut + duree, refus());
            PilotageAgregats s = service(b);
            int[] faits = new int[1];
            journal(() -> faits[0] = s.prechauffer());
            assertEquals(b.moisEnregistres(), faits[0], "cas " + i + " : mois comptes = mois enregistres");
            int complets = debut == 1 ? 0 : Math.min(37, moisAvant(debut));
            assertEquals(complets, faits[0], "cas " + i + " : seuls les mois complets avant la panne (" + debut + ")");
        }
    }

    /** Lectures par mois mesurees sur une base saine : 1 lecture des mois connus, puis le meme nombre par mois. */
    private static int moisAvant(int panne) throws Exception {
        if (parMois == 0) {
            Base b = new Base(n -> false, refus());
            service(b).prechauffer();
            parMois = (b.lectures.size() - 1) / 37;
        }
        return (panne - 2) / parMois; // chiffres ET details lus
    }

    private static int parMois;

    @Test
    void uneAutreErreurGardeSonJournalEtNArretePasLeRattrapage() throws Exception {
        Base b = new Base(n -> n == 2, new PersistenceException("Unknown column 'x' in 'field list'"));
        PilotageAgregats s = service(b);
        List<LogRecord> lignes = journal(() -> assertEquals(37, s.prechauffer()));
        assertEquals(37, b.moisEnregistres());
        assertTrue(lignes.stream().anyMatch(x -> x.getThrown() != null), "la pile d'une vraie erreur reste");
    }

    @Test
    void lePrechauffageNEstPasRefuseApresUnePanne() throws Exception {
        PilotageAgregats enPanne = service(new Base(n -> true, refus()));
        journal(enPanne::prechauffer);
        Base b = new Base(n -> false, refus());
        assertEquals(37, service(b).prechauffer(), "base revenue : tout est calcule");
        assertEquals(37, b.moisEnregistres());
    }

    /** Contre-verification de Codex : la connexion meurt a la validation du mois, l'erreur vient du conteneur. */
    @Test
    void unePanneALaValidationCompteCommeUnePanneDeBase() throws Exception {
        PilotageAgregats s = service(new Base(n -> false, refus()));
        poser(s, "moiMeme", new PilotageAgregats() {
            @Override
            public Agregat calculerEtEnregistrer(String mois) {
                throw new javax.ejb.EJBTransactionRolledbackException("validation", refus());
            }
        });
        int avant = PilotageAgregats.pannesDeBase();
        journal(s::prechauffer);
        assertTrue(PilotageAgregats.pannesDeBase() > avant, "sans quoi la reprise n'est pas programmee");
    }
}
