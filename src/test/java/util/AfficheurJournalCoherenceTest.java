package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Afficheur client debranche (Ferke, 18/12) : 102 760 lignes GRAVE « This port appears to have been shutdown or
 * disconnected » en une journee, par rafales de 40 (une ligne par caractere, deux lignes de 20 caracteres par article).
 * Le journal du serveur tournait toutes les 35 a 60 minutes et cachait les vraies erreurs.
 *
 * Regles : une seule ligne GRAVE au debut d'une panne, puis au plus un rappel toutes les 10 minutes avec le nombre
 * d'echecs tus ; une ligne INFO quand l'afficheur redevient joignable, et la panne suivante est de nouveau signalee
 * tout de suite ; une ligne qui echoue s'arrete au premier caractere en echec ; un afficheur branche recoit toujours
 * ses 20 caracteres, sans aucune ligne au journal.
 */
class AfficheurJournalCoherenceTest {

    private static final Logger LOG = Logger.getLogger(Afficheur.class.getName());
    private static final long DIX_MINUTES = 10 * 60 * 1000L;

    private final List<LogRecord> journal = new ArrayList<>();
    private final Handler capture = new Handler() {
        @Override
        public void publish(LogRecord r) {
            journal.add(r);
        }

        @Override
        public void flush() {
        }

        @Override
        public void close() {
        }
    };

    /** Faux port : branche ou debranche, garde les caracteres recus. */
    static final class FauxPort implements Afficheur.Port {

        volatile boolean branche = true;
        boolean ouvert;
        final StringBuilder recu = new StringBuilder();
        int ecritures;
        /** echec une ecriture sur `echecTous` (0 : jamais) */
        int echecTous;
        /** bloque l'ecriture numero `bloqueA` (reussie) tant que `relache` n'est pas ouvert */
        int bloqueA = -1;
        final CountDownLatch dansEcriture = new CountDownLatch(1);
        final CountDownLatch relache = new CountDownLatch(1);

        @Override
        public boolean isOpen() {
            return ouvert;
        }

        @Override
        public void open() {
            ouvert = branche;
        }

        @Override
        public void close() {
            ouvert = false;
        }

        @Override
        public void write(char c) throws IOException {
            int n;
            synchronized (this) {
                n = ++ecritures;
            }
            if (!branche || (echecTous > 0 && n % echecTous == 0)) {
                throw new IOException("This port appears to have been shutdown or disconnected.");
            }
            synchronized (this) {
                recu.append(c);
            }
            if (n == bloqueA) {
                dansEcriture.countDown();
                try {
                    relache.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        }
    }

    @BeforeEach
    void brancher() {
        LOG.addHandler(capture);
    }

    @AfterEach
    void debrancher() {
        LOG.removeHandler(capture);
    }

    private long graves() {
        return journal.stream().filter(r -> r.getLevel() == Level.SEVERE).count();
    }

    private long infos() {
        return journal.stream().filter(r -> r.getLevel() == Level.INFO).count();
    }

    /** Un article affiche, comme SalesServiceImpl.afficheurProduit : libelle puis quantite et prix. */
    private static void article(Afficheur a, int i) {
        a.affichage("DOLIPRANE " + i);
        a.affichage("2*1.000 = 2.000", "begin");
    }

    @Test
    @DisplayName("Afficheur debranche : un article donne une seule ligne GRAVE, pas quarante")
    void unArticleUneLigne() {
        FauxPort port = new FauxPort();
        port.branche = false;
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        article(a, 1);
        assertEquals(1, graves(), "lignes GRAVE pour un article");
        assertTrue(port.ecritures <= 2,
                "une ligne en echec s'arrete au premier caractere : " + port.ecritures + " ecritures");
    }

    @Test
    @DisplayName("Journee de Ferke : 2 555 articles de 07:42 a 19:57, au plus une ligne par 10 minutes")
    void journeeFerke() {
        FauxPort port = new FauxPort();
        port.branche = false;
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        long duree = (12 * 60 + 15) * 60 * 1000L;
        int n = 2555;
        for (int i = 0; i < n; i++) {
            t[0] = duree * i / n;
            article(a, i);
        }
        long max = 1 + duree / DIX_MINUTES;
        assertTrue(graves() <= max, graves() + " lignes GRAVE (au plus " + max + ", 102 760 avant)");
        assertTrue(graves() >= 2, "les rappels existent : " + graves());
        assertTrue(journal.stream().filter(r -> r.getLevel() == Level.SEVERE).skip(1)
                .allMatch(r -> r.getMessage().contains("chec(s) tus")), "les rappels donnent le nombre d'echecs tus");
    }

    @Test
    @DisplayName("Afficheur branche : 20 caracteres par ligne, aucune ligne au journal")
    void branche() {
        FauxPort port = new FauxPort();
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        a.affichage("TOTAL");
        a.affichage("1.500", "begin");
        assertEquals("TOTAL               " + "               1.500", port.recu.toString());
        assertEquals(0, journal.size());
    }

    @Test
    @DisplayName("Panne, retour, nouvelle panne : signalee tout de suite, retour en INFO")
    void retourPuisNouvellePanne() {
        FauxPort port = new FauxPort();
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        port.branche = false;
        article(a, 1);
        article(a, 2);
        assertEquals(1, graves());
        t[0] = 60_000;
        port.branche = true;
        article(a, 3);
        assertEquals(1, infos(), "retour signale une fois");
        assertTrue(port.recu.toString().endsWith("2*1.000 = 2.000"), "l'article 3 est affiche en entier");
        t[0] = 120_000;
        port.branche = false;
        article(a, 4);
        assertEquals(2, graves(), "la nouvelle panne est signalee sans attendre 10 minutes");
    }

    @Test
    @DisplayName("Coherence : 5 000 suites tirees au hasard (graine fixe), journal borne et affichage complet")
    void coherence() {
        Random rnd = new Random(20261218L);
        for (int k = 0; k < 5000; k++) {
            journal.clear();
            FauxPort port = new FauxPort();
            long[] t = { 0 };
            Afficheur a = new Afficheur("COM" + (1 + rnd.nextInt(9)), port, () -> t[0]);
            int pannes = 0;
            long tempsEnPanne = 0;
            boolean enPanne = false;
            int lignesReussies = 0;
            int articles = 1 + rnd.nextInt(60);
            for (int i = 0; i < articles; i++) {
                if (rnd.nextInt(5) == 0) {
                    port.branche = !port.branche;
                }
                long pas = rnd.nextInt(4) == 0 ? rnd.nextInt(30 * 60 * 1000) : rnd.nextInt(20_000);
                if (enPanne) {
                    tempsEnPanne += pas;
                }
                t[0] += pas;
                int avant = port.recu.length();
                String texte = "ART" + rnd.nextInt(100000);
                a.affichage(texte);
                if (port.branche) {
                    assertEquals(20, port.recu.length() - avant, "ligne complete quand l'afficheur est branche");
                    lignesReussies++;
                    enPanne = false;
                } else {
                    if (!enPanne) {
                        pannes++;
                    }
                    enPanne = true;
                }
            }
            long max = pannes + tempsEnPanne / DIX_MINUTES + 1;
            assertTrue(graves() <= max,
                    "cas " + k + " : " + graves() + " GRAVE pour " + pannes + " panne(s), au plus " + max);
            assertTrue(graves() >= pannes,
                    "cas " + k + " : chaque panne est signalee (" + graves() + " / " + pannes + ")");
            assertTrue(infos() <= pannes, "cas " + k + " : au plus un retour par panne");
            assertEquals(lignesReussies * 20, port.recu.length(),
                    "cas " + k + " : rien de perdu quand l'afficheur est branche");
        }
    }

    @Test
    @DisplayName("Contre-verification Codex : une panne survenue pendant l'affichage d'une autre requete est signalee")
    void panneConcurrenteSignalee() throws Exception {
        FauxPort port = new FauxPort();
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        port.branche = false;
        a.affichage("AVANT");
        assertEquals(1, graves());
        port.branche = true;
        port.bloqueA = port.ecritures + 20; // dernier caractere de la ligne de A, reussi, puis A est suspendu
        Thread ta = new Thread(() -> a.affichage("LIGNE A"));
        ta.start();
        assertTrue(port.dansEcriture.await(5, TimeUnit.SECONDS), "A est dans sa derniere ecriture");
        port.branche = false;
        Thread tb = new Thread(() -> a.affichage("LIGNE B"));
        tb.start();
        tb.join(500);
        port.relache.countDown();
        ta.join(5000);
        tb.join(5000);
        LogRecord dernier = journal.get(journal.size() - 1);
        assertEquals(Level.SEVERE, dernier.getLevel(),
                "la derniere ecriture a echoue : le journal doit finir sur une panne, pas sur un retour");
        assertEquals(2, graves(), "la nouvelle panne de B est signalee");
    }

    @Test
    @DisplayName("Contre-verification Codex : le rappel donne le nombre exact d'echecs tus")
    void nombreExactDEchecsTus() {
        FauxPort port = new FauxPort();
        port.branche = false;
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        a.affichage("PREMIER"); // signale
        for (int i = 1; i <= 5; i++) {
            t[0] = i * 60_000L;
            a.affichage("TU " + i); // 5 echecs tus
        }
        t[0] = DIX_MINUTES;
        a.affichage("RAPPEL"); // le rappel, signale lui-meme
        assertEquals(2, graves());
        LogRecord rappel = journal.get(journal.size() - 1);
        assertEquals(5, ((Number) rappel.getParameters()[2]).intValue(), "echecs tus entre les deux lignes");
    }

    @Test
    @DisplayName("Contre-verification Codex : une donnee nulle n'est pas une panne de l'afficheur")
    void donneeNulleNestPasUnePanne() {
        FauxPort port = new FauxPort();
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        a.affichage(null);
        a.affichage("TOTAL", null);
        assertTrue(journal.stream().noneMatch(r -> String.valueOf(r.getMessage()).contains("injoignable")),
                "aucune panne annoncee alors que l'afficheur repond");
        port.branche = false;
        a.affichage("VRAIE PANNE");
        assertTrue(journal.stream().anyMatch(r -> String.valueOf(r.getMessage()).contains("injoignable")),
                "la vraie panne qui suit est signalee");
    }

    @Test
    @DisplayName("Contre-verification Codex : afficheur instable (une ecriture sur quatre en echec), pas de rafale")
    void afficheurInstable() {
        FauxPort port = new FauxPort();
        port.echecTous = 4;
        long[] t = { 0 };
        Afficheur a = new Afficheur("COM9", port, () -> t[0]);
        for (int i = 0; i < 30; i++) {
            a.affichage("INSTABLE " + i);
        }
        assertEquals(1, graves(), "une seule panne tant qu'aucune ligne n'arrive entiere");
        assertEquals(0, infos(), "pas de retour annonce sans ligne complete");
    }

    @Test
    @DisplayName("Aucun port configure : aucune ligne au journal, rien n'est envoye")
    void aucunPortConfigure() {
        long[] t = { 0 };
        Afficheur a = new Afficheur("", null, () -> t[0]);
        a.affichage("TOTAL");
        a.affichage("1.500", "begin");
        assertEquals(0, journal.size());
    }
}
