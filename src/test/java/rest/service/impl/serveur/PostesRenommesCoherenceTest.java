package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 09/12, point 4 : « DESKTOP-1S2UVH4 est configuré en serveur alors que la base est sur SERVEUR » restait
 * affiche, avec le meme nom, apres correction et meme apres avoir renomme le poste.
 * <ul>
 * <li>une machine renommee laisse sa ligne sous l'ancien nom : elle n'est plus comptee (meme empreinte, meme domaine,
 * plus relevee depuis l'apparition du nouveau nom) ;</li>
 * <li>deux machines clonees (meme empreinte) qui tournent toutes les deux restent comptees ;</li>
 * <li>l'alerte dit quel fichier le poste a lu et quand il a ete releve.</li>
 * </ul>
 * Cas fixes, puis 5 000 jeux tires au hasard (graine fixe) verifies par leurs regles.
 */
class PostesRenommesCoherenceTest {

    private static final LocalDateTime MAINTENANT = LocalDateTime.of(2026, 12, 9, 10, 0);
    private static final String M = "0123456789abcdef0123456789abcdef";

    private static PostesReglages.Poste poste(String hote, String domaine, boolean serveur, boolean base,
            String machine, LocalDateTime premier, LocalDateTime releve) {
        PostesReglages.Poste p = new PostesReglages.Poste();
        p.hote = hote;
        p.domaine = domaine;
        p.serveur = serveur;
        p.mariadbLocale = base;
        p.machine = machine;
        p.premierReleve = premier;
        p.releve = releve;
        p.pool = 10;
        return p;
    }

    private static PostesReglages.Poste serveur() {
        return poste("SERVEUR", "domain1", true, true, "ffff", MAINTENANT.minusDays(90), MAINTENANT.minusMinutes(3));
    }

    @Test
    void ancienNomDUnePosteRenommeNEstPlusSignaleEnServeur() {
        PostesReglages.Poste ancien = poste("DESKTOP-1S2UVH4", "domain1", true, false, M, MAINTENANT.minusDays(40),
                MAINTENANT.minusMinutes(20));
        PostesReglages.Poste nouveau = poste("CAISSE7", "domain1", false, false, M, MAINTENANT.minusMinutes(10),
                MAINTENANT.minusMinutes(2));
        List<String> a = PostesReglages.alertes(Arrays.asList(serveur(), ancien, nouveau), 10, -1, MAINTENANT);
        assertTrue(a.stream().noneMatch(x -> x.contains("configuré en serveur")), a.toString());
        assertTrue(a.contains("« DESKTOP-1S2UVH4 » (domain1) porte maintenant le nom « CAISSE7 » (même machine) : son"
                + " ancienne ligne n'est plus comptée ; « Retirer » l'enlève de la liste."), a.toString());
        assertEquals("CAISSE7", ancien.renommeEn);
        assertEquals("", nouveau.renommeEn);
        assertEquals("CAISSE7", ancien.json(MAINTENANT).getString("renommeEn"));
    }

    @Test
    void machinesCloneesToutesDeuxVivantesRestentComptees() {
        PostesReglages.Poste a = poste("CAISSE1", "domain1", true, false, M, MAINTENANT.minusDays(30),
                MAINTENANT.minusMinutes(5));
        PostesReglages.Poste b = poste("CAISSE2", "domain1", false, false, M, MAINTENANT.minusDays(20),
                MAINTENANT.minusMinutes(4));
        List<String> l = PostesReglages.alertes(Arrays.asList(serveur(), a, b), 10, -1, MAINTENANT);
        assertTrue(l.stream().anyMatch(x -> x.startsWith("« CAISSE1 » est configuré en serveur")), l.toString());
        assertTrue(l.stream().noneMatch(x -> x.contains("porte maintenant")), l.toString());
    }

    @Test
    void empreinteInconnueOuAutreDomaineJamaisPrisPourUnRenommage() {
        PostesReglages.Poste sans = poste("VIEUX", "domain1", true, false, "", MAINTENANT.minusDays(40),
                MAINTENANT.minusMinutes(20));
        PostesReglages.Poste sans2 = poste("NEUF", "domain1", false, false, "", MAINTENANT.minusMinutes(10),
                MAINTENANT.minusMinutes(2));
        PostesReglages.Poste autreDomaine = poste("AUTRE", "domain2", false, false, M, MAINTENANT.minusMinutes(10),
                MAINTENANT.minusMinutes(2));
        PostesReglages.Poste ici = poste("ICI", "domain1", true, false, M, MAINTENANT.minusDays(40),
                MAINTENANT.minusMinutes(20));
        assertTrue(PostesReglages.renommes(Arrays.asList(sans, sans2, autreDomaine, ici)).isEmpty());
        /* premier releve inconnu (ligne d'une ancienne version) : rien n'est deduit */
        PostesReglages.Poste inconnu = poste("NEUF2", "domain1", false, false, M, null, MAINTENANT);
        assertTrue(PostesReglages.renommes(Arrays.asList(ici, inconnu)).isEmpty());
    }

    @Test
    void alerteDonneLeFichierLuEtLaDateDuReleve() {
        PostesReglages.Poste c = poste("DESKTOP-1S2UVH4", "domain1", true, false, M, MAINTENANT.minusDays(3),
                LocalDateTime.of(2026, 12, 9, 9, 32));
        c.fichier = "D:\\prestige\\config\\dicisms.properties";
        PostesReglages.Poste s = serveur();
        s.serveur = false;
        s.fichier = "C:\\Users\\pharma\\Documents\\dicisms.properties";
        List<String> l = PostesReglages.alertes(Arrays.asList(s, c), 10, -1, MAINTENANT);
        assertTrue(l.contains("« DESKTOP-1S2UVH4 » est configuré en serveur alors que la base est sur « SERVEUR » :"
                + " c'est une caisse. Mettez application.mode=client dans son dicisms.properties (fichier lu :"
                + " D:\\prestige\\config\\dicisms.properties), puis redémarrez son Payara ; relevé du 09/12/2026 à 09:32,"
                + " l'alerte s'en va au relevé suivant. Sinon il lance aussi les tâches du serveur (stock du jour,"
                + " notifications, campagnes, réapprovisionnement) en double."), l.toString());
        assertTrue(
                l.stream()
                        .anyMatch(x -> x.startsWith("« SERVEUR » héberge la base mais est configuré en client")
                                && x.contains("(fichier lu : C:\\Users\\pharma\\Documents\\dicisms.properties)")),
                l.toString());
        /* fichier inconnu (ancienne version sur le poste) : la phrase reste juste, sans parentheses vides */
        c.fichier = "";
        l = PostesReglages.alertes(Arrays.asList(serveur(), c), 10, -1, MAINTENANT);
        assertTrue(l.stream().anyMatch(x -> x.contains("dans son dicisms.properties, puis redémarrez son Payara")),
                l.toString());
        assertTrue(l.stream().noneMatch(x -> x.contains("()") || x.contains("fichier lu :")), l.toString());
    }

    /** 5 000 jeux de 2 a 8 postes, graine fixe : chaque alerte et chaque renommage verifies par leurs regles. */
    @Test
    void coherenceSurTiragesAuHasard() {
        Random r = new Random(20261209L);
        String[] machines = { "", "m1", "m2", "m3" };
        String[] domaines = { "domain1", "domain2" };
        for (int t = 0; t < 5000; t++) {
            List<PostesReglages.Poste> l = new ArrayList<>();
            int n = 2 + r.nextInt(7);
            for (int i = 0; i < n; i++) {
                LocalDateTime releve = MAINTENANT.minusMinutes(r.nextInt(4 * 24 * 60));
                LocalDateTime premier = r.nextInt(6) == 0 ? null : releve.minusMinutes(r.nextInt(60 * 24 * 60));
                l.add(poste("P" + i, domaines[r.nextInt(2)], r.nextBoolean(), i == 0 || r.nextInt(8) == 0,
                        machines[r.nextInt(machines.length)], premier, releve));
            }
            List<String> alertes = PostesReglages.alertes(l, 8, 120, MAINTENANT);
            List<PostesReglages.Poste> renommes = PostesReglages.renommes(l);
            for (PostesReglages.Poste a : l) {
                String essai = "tirage " + t + ", " + a.hote + " : " + alertes;
                boolean renomme = renommes.contains(a);
                /* regle du renommage : meme empreinte non vide, meme domaine, autre nom, apparu apres son releve */
                boolean attendu = !a.machine.isEmpty() && l.stream()
                        .anyMatch(b -> b != a && b.machine.equals(a.machine) && b.domaine.equals(a.domaine)
                                && !b.hote.equals(a.hote) && b.premierReleve != null
                                && b.premierReleve.isAfter(a.releve));
                assertEquals(attendu, renomme, essai);
                assertEquals(renomme, !a.renommeEn.isEmpty(), essai);
                /* un ancien nom n'est jamais dans les alertes de configuration, ni compte comme « sans releve » */
                if (renomme) {
                    PostesReglages.Poste nouveau = l.stream().filter(b -> b.hote.equals(a.renommeEn)).findFirst().get();
                    assertTrue(nouveau.premierReleve.isAfter(a.releve) && nouveau.machine.equals(a.machine), essai);
                    assertFalse(alertes.stream()
                            .anyMatch(x -> x.startsWith("« " + a.hote + " » est configuré")
                                    || x.startsWith("« " + a.hote + " » héberge")
                                    || x.startsWith("Pas de relevé de « " + a.hote + " »")),
                            essai);
                    assertEquals(1, alertes.stream().filter(x -> x.startsWith(
                            "« " + a.hote + " » (" + a.domaine + ") porte maintenant le nom « " + a.renommeEn + " »"))
                            .count(), essai);
                }
                /* jamais deux alertes de configuration pour la meme machine */
                assertTrue(alertes.stream().filter(x -> x.startsWith("« " + a.hote + " » est configuré")
                        || x.startsWith("« " + a.hote + " » héberge")).count() <= 1, essai);
                /* toute alerte de configuration porte la date du releve du poste */
                alertes.stream().filter(x -> x.startsWith("« " + a.hote + " » est configuré"))
                        .forEach(x -> assertTrue(
                                x.contains("relevé du " + a.releve
                                        .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy 'à' HH:mm"))),
                                essai));
            }
        }
    }
}
