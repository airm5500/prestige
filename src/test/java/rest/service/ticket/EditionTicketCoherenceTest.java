package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Date;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12/2026, point 14 : coherence de « ORIGINAL / DUPLICATA ». Des milliers de documents tires au hasard
 * (graine fixe), chacun avec une suite d'impressions et d'apercus melanges :
 * <ul>
 * <li>un document posterieur a la mise en service : la premiere impression reelle est l'original, toutes les suivantes
 * des duplicatas ; un document anterieur : toujours duplicata ;</li>
 * <li>l'apercu annonce exactement ce que la prochaine impression portera, et ne compte pas comme une edition ;</li>
 * <li>la mention « DUPLICATA » est dans le titre si et seulement si c'est un duplicata, une seule fois, et le numero de
 * bon reste lisible a sa place.</li>
 * </ul>
 */
class EditionTicketCoherenceTest {

    private static final long GRAINE = 20261203L;

    @Test
    void premiereEditionOriginalePuisDuplicatas() {
        Random r = new Random(GRAINE);
        Date debut = new Date(1_800_000_000_000L);
        int originaux = 0;
        int duplicatas = 0;
        int anciens = 0;
        for (int k = 0; k < 5000; k++) {
            boolean ancien = r.nextInt(5) == 0;
            Date date = new Date(debut.getTime() + (ancien ? -1 : 1) * (1 + (long) r.nextInt(1_000_000_000)));
            Date debutConnu = r.nextInt(30) == 0 ? null : debut;
            long tracees = 0;
            int actions = 1 + r.nextInt(8);
            boolean premiereVue = false;
            for (int a = 0; a < actions; a++) {
                boolean apercu = r.nextInt(3) == 0;
                boolean dup = EditionTicket.duplicata(tracees, date, debutConnu);
                boolean attendu = tracees > 0 || (ancien && debutConnu != null);
                assertEquals(attendu, dup, "document " + k + " action " + a);
                if (!apercu) {
                    if (!premiereVue && !ancien) {
                        assertFalse(dup, "la premiere edition n'est jamais un duplicata, document " + k);
                    }
                    premiereVue = true;
                    tracees++; // une impression (deux exemplaires a la cloture) = une ligne
                    if (dup) {
                        duplicatas++;
                    } else {
                        originaux++;
                    }
                }
                if (ancien && debutConnu != null) {
                    anciens++;
                }
            }
        }
        assertTrue(originaux > 1000 && duplicatas > 1000 && anciens > 500,
                "jeu varie : " + originaux + " originaux, " + duplicatas + " duplicatas, " + anciens + " anciens");
    }

    @Test
    void titreDeLEdition() {
        Random r = new Random(GRAINE + 1);
        String[] bases = { "Ticket N° ", "Ticket N° ", "Règlement de la facture N°", "" };
        for (int k = 0; k < 5000; k++) {
            String num = String.valueOf(r.nextInt(1_000_000));
            String base = bases[r.nextInt(bases.length)];
            String bon = r.nextInt(3) == 0 && !base.isEmpty() ? " | Bon N°:: " + r.nextInt(99999) : "";
            String titre = base.isEmpty() ? "" : base + num + bon;
            boolean dup = r.nextBoolean();
            String t = EditionTicket.titre(titre, dup);
            assertEquals(dup, EditionTicket.estDuplicata(t), t);
            assertEquals(dup ? 1 : 0, t.split("DUPLICATA", -1).length - 1, "une seule mention : " + t);
            assertEquals(t, EditionTicket.titre(t, dup), "jamais deux fois : " + t);
            if (!dup) {
                assertEquals(titre, t);
            }
            // le numero de bon reste lu par le nouveau modele (bloc du client)
            String[] tb = ConversionTicket.titreEtBon(t);
            String[] tbAvant = ConversionTicket.titreEtBon(titre);
            assertEquals(tbAvant[1], tb[1], "bon conserve : " + t);
            if (!base.isEmpty()) {
                assertTrue(ConversionTicket.titreVente(tb[0]).contains(num), t);
            }
        }
        assertEquals("DUPLICATA", EditionTicket.titre("", true));
        assertEquals("DUPLICATA", EditionTicket.titre(null, true));
        assertEquals("", EditionTicket.titre(null, false));
        assertEquals("Ticket N° 12 - DUPLICATA | Bon N°:: 55", EditionTicket.titre("Ticket N° 12 | Bon N°:: 55", true));
    }

    private static String texte(TicketDocument d) {
        return d.blocsNonVides().stream().flatMap(b -> b.elements.stream()).map(Object::toString)
                .collect(java.util.stream.Collectors.joining("\n"));
    }

    /** Recus de reglement (differe, facture) et ticket de vente : la mention se voit sur le nouveau modele. */
    @Test
    void mentionSurLeTicketDessine() {
        for (ModeleTicket m : new ModeleTicket[] { ModeleTicket.REGLEMENT_DIFFERE, ModeleTicket.REGLEMENT_FACTURE,
                ModeleTicket.VENTE }) {
            for (boolean dup : new boolean[] { false, true }) {
                for (int mm : new int[] { 58, 80 }) {
                    ConversionTicket.Source s = ExemplesTicket.exemple(m, mm);
                    s.titre = EditionTicket.titre(s.titre, dup);
                    String t = texte(ConversionTicket.convertir(s, new ReglagesTicket(m)));
                    assertEquals(dup, t.contains("DUPLICATA"), m + " " + mm + " mm, duplicata " + dup + "\n" + t);
                }
            }
        }
    }
}
