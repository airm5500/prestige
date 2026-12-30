package rest.service.impl.mouvements;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.impl.mouvements.CumulMouvements.Ligne;
import rest.service.impl.mouvements.CumulMouvements.Stock;
import util.Constant;

/**
 * Demande mobile 81 : quantites vendue / entree / autres sorties d'une periode. Regles verifiees sur des milliers de
 * suites de mouvements tirees au hasard (graine fixe), ecrites comme le serveur les ecrit (stock avant / apres) :
 * <ul>
 * <li>somme des mouvements = ecart de stock : entree - vendue - autres sorties = stock a la fin - stock au debut ;</li>
 * <li>THEORIQUE : Stock_Init + recu + (entree - vendue - autres) = stock actuel, l'entree du BL pointe exclue ;</li>
 * <li>jamais negatif ; vendue = ventes - annulations de la periode, 0 au plus bas, le surplus d'annulations en entree
 * ;</li>
 * <li>bornes : un mouvement de la seconde du debut est exclu, celui de la fin compris ; periode vide = 0 / 0 / 0 ;</li>
 * <li>reserve : assort = entree, reassort = sortie, ajustement = son ecart ; les ventes du rayon n'y comptent pas.</li>
 * </ul>
 */
class MouvementsPointageCoherenceTest {

    private static final long GRAINE = 20261215L;
    private static final int CAS = 5000;
    private static final LocalDateTime T0 = LocalDateTime.of(2026, 12, 15, 8, 0, 0);

    /** Suite de mouvements simulee : le rayon et la reserve d'un produit, avec leur stock a chaque instant. */
    private static final class Simulation {
        final List<Ligne> lignes = new ArrayList<>();
        final List<int[]> rayonA = new ArrayList<>(); // [seconde, stock rayon apres]
        final List<int[]> reserveA = new ArrayList<>();
        int rayon;
        int reserve;
        long ventes;
        long annulations;
        int ventesDansPeriode;
        int annulationsDansPeriode;
        final Set<String> ligneBl = new HashSet<>();
        int recuBl;
        int seconde;

        Simulation(int rayon, int reserve) {
            this.rayon = rayon;
            this.reserve = reserve;
            rayonA.add(new int[] { 0, rayon });
            reserveA.add(new int[] { 0, reserve });
        }

        LocalDateTime t() {
            return T0.plusSeconds(seconde);
        }

        void general(String type, int qteMvt, int nouveau, String pkey) {
            lignes.add(Ligne.generale(type, t(), qteMvt, rayon, nouveau, pkey));
            rayon = nouveau;
            rayonA.add(new int[] { seconde, rayon });
        }

        void transfert(String type, int q, int nouveauRayon, int nouvelleReserve) {
            lignes.add(Ligne.reserve(type, t(), q, rayon, nouveauRayon, reserve, nouvelleReserve));
            rayon = nouveauRayon;
            reserve = nouvelleReserve;
            rayonA.add(new int[] { seconde, rayon });
            reserveA.add(new int[] { seconde, reserve });
        }

        /** Stock a la fin de la seconde {@code s} (apres tous ses mouvements). */
        static int stockA(List<int[]> serie, int s) {
            int v = serie.get(0)[1];
            for (int[] p : serie) {
                if (p[0] <= s) {
                    v = p[1];
                }
            }
            return v;
        }
    }

    /** Un mouvement au hasard, ecrit comme le serveur l'ecrit. */
    private static void mouvement(Random r, Simulation s, boolean dansPeriode, boolean blPointe) {
        int q = 1 + r.nextInt(r.nextInt(10) == 0 ? 60 : 6);
        switch (r.nextInt(14)) {
        case 0:
        case 1:
        case 2: { // vente cloturee (comptant, assurance, carnet) ou vente depot
            String type = r.nextInt(8) == 0 ? CumulMouvements.VENTE_DEPOT_EXTENSION : CumulMouvements.VENTE;
            s.general(type, q, s.rayon - q, "vente");
            s.ventes += q;
            if (dansPeriode) {
                s.ventesDansPeriode += q;
            }
            break;
        }
        case 3: { // annulation (qteMvt negative, stock rendu), parfois d'une vente d'avant la periode
            String type = r.nextInt(8) == 0 ? CumulMouvements.ANNULATION_VENTE_DEPOT_EXTENSION
                    : CumulMouvements.ANNULATION_DE_VENTE;
            s.general(type, -q, s.rayon + q, "annulation");
            s.annulations += q;
            if (dansPeriode) {
                s.annulationsDansPeriode += q;
            }
            break;
        }
        case 4: { // entree d'un BL (le BL pointe, ou un autre)
            boolean duBl = blPointe && r.nextBoolean();
            String pkey = duBl ? "ligne-bl-pointe" : "autre-bl-" + r.nextInt(1000);
            s.general(CumulMouvements.ENTREE_EN_STOCK, q, s.rayon + q, pkey);
            if (duBl) {
                s.recuBl += q;
            }
            break;
        }
        case 5:
            s.general(CumulMouvements.AJUSTEMENT_POSITIF, q, s.rayon + q, "ajustement");
            break;
        case 6:
            s.general(CumulMouvements.AJUSTEMENT_NEGATIF, -q, s.rayon - q, "ajustement");
            break;
        case 7:
            if (r.nextInt(3) == 0) { // annulation d'un retour fournisseur : type 09 garde, quantite negative, stock
                                     // rendu
                s.general(CumulMouvements.RETOUR_FOURNISSEUR, -q, s.rayon + q, "annulation-retour");
            } else {
                s.general(r.nextBoolean() ? CumulMouvements.PERIME : CumulMouvements.RETOUR_FOURNISSEUR, q, s.rayon - q,
                        "sortie");
            }
            break;
        case 8: { // deconditionnement : quantite positive, le sens suit le type
            boolean positif = r.nextBoolean();
            s.general(positif ? CumulMouvements.DECONDITIONNEMENT_POSITIF : CumulMouvements.DECONDITIONNEMENT_NEGATIF,
                    q, s.rayon + (positif ? q : -q), "decond");
            break;
        }
        case 9: { // inventaire : qteMvt = quantite comptee, ecart par le stock avant / apres
            int compte = Math.max(0, s.rayon + r.nextInt(11) - 5);
            s.general(CumulMouvements.INVENTAIRE, compte, compte, "inventaire");
            break;
        }
        case 10: // reserve -> rayon
            s.transfert(CumulMouvements.REASSORT, q, s.rayon + q, s.reserve - q);
            break;
        case 11: // rayon -> reserve
            s.transfert(CumulMouvements.ASSORT, q, s.rayon - q, s.reserve + q);
            break;
        case 12: { // ajustement de la reserve (inventaire de reserve), rayon inchange
            int nouvelle = Math.max(0, s.reserve + r.nextInt(9) - 4);
            s.transfert("AJUSTEMENT", Math.abs(nouvelle - s.reserve), s.rayon, nouvelle);
            break;
        }
        default: // type inconnu (creation, retour depot) : par son stock avant / apres
            s.general(r.nextBoolean() ? "10" : "13", q, s.rayon + (r.nextBoolean() ? q : -q), "autre");
        }
    }

    @Test
    @DisplayName("Annulation d'un retour fournisseur (09 negatif, RegleAnnulationStock) : entree, pas sortie")
    void annulationRetourFournisseur() {
        CumulMouvements annule = new CumulMouvements().general(CumulMouvements.RETOUR_FOURNISSEUR, -3, 7, 10);
        assertEquals(0, annule.qteVendue());
        assertEquals(3, annule.qteEntree());
        assertEquals(0, annule.qteAutresSorties());
        assertEquals(3L, annule.variation());
        CumulMouvements allerRetour = new CumulMouvements().general(CumulMouvements.RETOUR_FOURNISSEUR, 3, 10, 7)
                .general(CumulMouvements.RETOUR_FOURNISSEUR, -3, 7, 10);
        assertEquals(0L, allerRetour.variation());
        assertEquals(3, allerRetour.qteEntree());
        assertEquals(3, allerRetour.qteAutresSorties());
    }

    @Test
    @DisplayName("UG rattrapees (15) : une entree ; rattrapage annule (15 negatif) : une sortie")
    void ugRattrapees() {
        CumulMouvements c = new CumulMouvements().general(Constant.UG_RATTRAPEE, 4, 10, 14);
        assertEquals(4, c.qteEntree());
        assertEquals(0, c.qteAutresSorties());
        assertEquals(4L, c.variation());
        assertEquals(0L, c.general(Constant.UG_RATTRAPEE, -4, 14, 10).variation());
        assertEquals(0, c.qteVendue());
    }

    @Test
    @DisplayName("Somme des mouvements = ecart de stock, jamais negatif, ventes nettes (rayon et reserve, MACHINE)")
    void sommeEgaleEcartDeStock() {
        Random r = new Random(GRAINE);
        int annulationsEnEntree = 0;
        int periodesVides = 0;
        for (int cas = 0; cas < CAS; cas++) {
            Simulation s = new Simulation(r.nextInt(200), r.nextInt(100));
            int avant = r.nextInt(15), pendant = r.nextInt(25), apres = r.nextInt(5);
            for (int i = 0; i < avant; i++) {
                s.seconde += r.nextInt(3); // plusieurs mouvements dans la meme seconde
                mouvement(r, s, false, false);
            }
            int debut = s.seconde;
            for (int i = 0; i < pendant; i++) {
                s.seconde += 1 + r.nextInt(3);
                mouvement(r, s, true, false);
            }
            int fin = s.seconde;
            for (int i = 0; i < apres; i++) {
                s.seconde += 1 + r.nextInt(3);
                mouvement(r, s, false, false);
            }
            // depuis : dans la seconde du debut (fraction ignoree), jusqua : fin de la periode
            LocalDateTime depuis = T0.plusSeconds(debut).plusNanos(r.nextInt(999_000_000));
            LocalDateTime jusqua = T0.plusSeconds(fin);
            for (Stock stock : Stock.values()) {
                CumulMouvements c = CumulMouvements.cumuler(stock, s.lignes, depuis, jusqua, Collections.emptySet());
                List<int[]> serie = stock == Stock.RAYON ? s.rayonA : s.reserveA;
                long attendu = Simulation.stockA(serie, fin) - Simulation.stockA(serie, debut);
                String contexte = "cas " + cas + " " + stock;
                assertEquals(attendu, c.variation(), contexte);
                assertEquals(attendu, (long) c.qteEntree() - c.qteVendue() - c.qteAutresSorties(), contexte);
                assertTrue(c.qteVendue() >= 0 && c.qteEntree() >= 0 && c.qteAutresSorties() >= 0, contexte);
                if (stock == Stock.RAYON) {
                    int net = s.ventesDansPeriode - s.annulationsDansPeriode;
                    assertEquals(Math.max(0, net), c.qteVendue(), contexte);
                    if (net < 0) {
                        annulationsEnEntree++;
                    }
                } else {
                    assertEquals(0, c.qteVendue(), contexte + " : aucune vente dans la reserve");
                }
                if (pendant == 0) {
                    periodesVides++;
                    assertEquals(0, c.qteVendue() + c.qteEntree() + c.qteAutresSorties(), contexte);
                }
            }
        }
        assertTrue(annulationsEnEntree > 20, "cas d'annulations plus fortes que les ventes : " + annulationsEnEntree);
        assertTrue(periodesVides > 20, "periodes vides : " + periodesVides);
    }

    @Test
    @DisplayName("THEORIQUE : Stock_Init + recu + entree - vendue - autres = stock actuel, entree du BL exclue")
    void theoriqueExplique() {
        Random r = new Random(GRAINE + 1);
        int blEntre = 0;
        for (int cas = 0; cas < CAS; cas++) {
            Simulation s = new Simulation(r.nextInt(150), r.nextInt(50));
            for (int i = r.nextInt(10); i > 0; i--) {
                s.seconde += r.nextInt(2);
                mouvement(r, s, false, false);
            }
            // creation de la ligne du BL : Stock_Init fige maintenant ; quantite recue (UG comprises) annoncee
            int stockInit = s.rayon;
            LocalDateTime creation = s.t();
            int recue = 1 + r.nextInt(30);
            boolean entre = r.nextBoolean();
            int n = r.nextInt(25);
            int entreeA = entre ? r.nextInt(n + 1) : -1;
            for (int i = 0; i <= n; i++) {
                s.seconde += 1 + r.nextInt(2);
                if (i == entreeA) { // validation du BL pendant le pointage : l'entree de la ligne pointee
                    s.general(CumulMouvements.ENTREE_EN_STOCK, recue, s.rayon + recue, "ligne-bl-pointe");
                    blEntre++;
                } else if (i < n) {
                    mouvement(r, s, true, false);
                }
            }
            LocalDateTime maintenant = s.t();
            Set<String> exclues = Collections.singleton("ligne-bl-pointe");
            CumulMouvements c = CumulMouvements.cumuler(Stock.RAYON, s.lignes, creation, maintenant, exclues);
            int theorique = stockInit + recue;
            int actuel = s.rayon + (entre ? 0 : recue); // BL pas encore entre : le compte trouve aussi la livraison
            assertEquals(actuel, theorique + c.qteEntree() - c.qteVendue() - c.qteAutresSorties(), "cas " + cas);
            assertTrue(c.qteVendue() >= 0 && c.qteEntree() >= 0 && c.qteAutresSorties() >= 0, "cas " + cas);
            // MACHINE sur la meme periode : l'entree du BL est comptee
            CumulMouvements m = CumulMouvements.cumuler(Stock.RAYON, s.lignes, creation, maintenant,
                    Collections.emptySet());
            assertEquals((long) c.qteEntree() - c.qteVendue() + (entre ? recue : 0),
                    (long) m.qteEntree() - m.qteVendue(), "cas " + cas);
        }
        assertTrue(blEntre > 1000, "BL entres pendant le pointage : " + blEntre);
    }

    @Test
    @DisplayName("Bornes : seconde du debut exclue, fin comprise, periode vide ou inversee = 0 / 0 / 0")
    void bornes() {
        LocalDateTime d = T0.plusSeconds(10);
        List<Ligne> l = new ArrayList<>();
        l.add(Ligne.generale(CumulMouvements.VENTE, d, 2, 10, 8, "a")); // meme seconde que depuis : exclue
        l.add(Ligne.generale(CumulMouvements.VENTE, d.plusSeconds(1), 3, 8, 5, "b"));
        l.add(Ligne.generale(CumulMouvements.ENTREE_EN_STOCK, d.plusSeconds(5), 4, 5, 9, "c")); // = jusqua : comprise
        l.add(Ligne.generale(CumulMouvements.VENTE, d.plusSeconds(6), 1, 9, 8, "d")); // apres : exclue
        CumulMouvements c = CumulMouvements.cumuler(Stock.RAYON, l, d.plusNanos(400_000_000), d.plusSeconds(5), null);
        assertEquals(3, c.qteVendue());
        assertEquals(4, c.qteEntree());
        assertEquals(0, c.qteAutresSorties());
        CumulMouvements vide = CumulMouvements.cumuler(Stock.RAYON, l, d.plusSeconds(6), d.plusSeconds(6), null);
        assertEquals(0, vide.qteVendue() + vide.qteEntree() + vide.qteAutresSorties());
        CumulMouvements inverse = CumulMouvements.cumuler(Stock.RAYON, l, d.plusSeconds(9), d, null);
        assertEquals(0, inverse.qteVendue() + inverse.qteEntree() + inverse.qteAutresSorties());
    }

    @Test
    @DisplayName("Periode : ISO 8601 avec ou sans fuseau, absent / illisible / futur = maintenant ; rendu avec fuseau")
    void periode() {
        ZoneId abidjan = ZoneId.of("Africa/Abidjan");
        ZoneId paris = ZoneId.of("Europe/Paris");
        LocalDateTime maintenant = LocalDateTime.of(2026, 12, 15, 10, 42, 7, 500_000_000);
        assertEquals(LocalDateTime.of(2026, 12, 15, 7, 58, 12),
                PeriodeMouvements.depuis("2026-12-15T07:58:12Z", abidjan, maintenant));
        assertEquals(LocalDateTime.of(2026, 12, 15, 8, 58, 12),
                PeriodeMouvements.depuis("2026-12-15T07:58:12Z", paris, maintenant));
        assertEquals(LocalDateTime.of(2026, 12, 15, 7, 58, 12, 123_000_000),
                PeriodeMouvements.depuis("2026-12-15T08:58:12.123+01:00", abidjan, maintenant));
        assertEquals(LocalDateTime.of(2026, 12, 15, 7, 58, 12),
                PeriodeMouvements.depuis("2026-12-15T07:58:12", abidjan, maintenant), "sans fuseau : UTC");
        for (String v : new String[] { null, "", "  ", "hier", "2026-13-45T00:00:00Z", "2027-01-01T00:00:00Z" }) {
            assertEquals(maintenant, PeriodeMouvements.depuis(v, abidjan, maintenant), String.valueOf(v));
        }
        assertEquals("2026-12-15T10:42:07Z", PeriodeMouvements.iso(maintenant, abidjan));
        assertEquals("2026-12-15T10:42:07+01:00", PeriodeMouvements.iso(maintenant, paris));
        // aller-retour : ce que le serveur rend, relu, redonne la meme seconde
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 2000; i++) {
            LocalDateTime t = maintenant.minusSeconds(r.nextInt(10_000_000));
            ZoneId z = r.nextBoolean() ? abidjan : (r.nextBoolean() ? paris : ZoneOffset.ofHours(-5));
            assertEquals(t.withNano(0), PeriodeMouvements.depuis(PeriodeMouvements.iso(t, z), z, maintenant));
        }
    }
}
