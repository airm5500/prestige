package rest.service.impl.taches;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import util.DeconditionnementCalcul;

/**
 * Plan du 14/12, point 9 : regles des taches internes, sur des milliers de cas tires au hasard (graine fixe).
 * <ul>
 * <li>validation d'une ligne de vente simulee comme MvtProduitServiceImpl.updateVenteStock : une tache « boîte ouverte
 * » si et seulement si des boites sont ouvertes, avec leur nombre exact (stock boite avant - apres) ; une tache « vente
 * a stock nul » si et seulement si le stock apres ouverture ne couvre pas la quantite ; une tache « prix modifie » si
 * et seulement si le prix de la ligne differe de la fiche ; stock de boite jamais negatif par l'ouverture ;</li>
 * <li>retard : faux avant le delai, vrai a partir du delai, monotone dans le temps ; delai 0 = tout de suite ;</li>
 * <li>delai lu du parametre : entier 0 a 30 jours, sinon 120 ;</li>
 * <li>statut montre : vente annulee = ANNULEE, vente non close = cachee, sinon le statut ; seule « en attente » se
 * traite ;</li>
 * <li>reference : une par (vente, produit), deux couples differents ne se confondent jamais.</li>
 * </ul>
 */
class TachesInternesCoherenceTest {

    private static final int CAS = 10000;

    /** Ligne simulee : renvoie les types signales, dans l'ordre de la boucle de validation. */
    private static List<String> valider(boolean detail, int contenance, int stockBoite, int stockDetail, int quantite,
            int prixFiche, int prixVente, int[] boitesOuvertes) {
        List<String> s = new ArrayList<>();
        if (TachesInternes.prixModifie(prixFiche, prixVente)) {
            s.add(TachesInternes.PRIX_MODIFIE);
        }
        int boiteApres = stockBoite;
        int detailApres = stockDetail;
        if (detail && stockDetail < quantite) {
            int virtuel = stockDetail + stockBoite * contenance;
            if (virtuel >= quantite) {
                int n = DeconditionnementCalcul.boitesNecessaires(stockDetail, quantite, contenance);
                boiteApres = stockBoite - n;
                detailApres = stockDetail + n * contenance;
            }
        }
        boitesOuvertes[0] = TachesInternes.boitesOuvertes(stockBoite, boiteApres);
        if (boitesOuvertes[0] > 0) {
            s.add(TachesInternes.DECONDITIONNEMENT);
        }
        if (TachesInternes.venteForcee(detail ? detailApres : stockDetail, quantite)) {
            s.add(TachesInternes.VENTE_STOCK_NUL);
        }
        return s;
    }

    @Test
    void validationDUneLigneDeVente() {
        Random r = new Random(14122026L);
        int avecBoite = 0, forcees = 0, prix = 0, rien = 0;
        for (int i = 0; i < CAS; i++) {
            boolean detail = r.nextInt(3) > 0;
            int contenance = 2 + r.nextInt(30);
            int stockBoite = r.nextInt(5) == 0 ? 0 : r.nextInt(6);
            int stockDetail = r.nextInt(5) == 0 ? 0 : r.nextInt(25);
            int quantite = 1 + r.nextInt(r.nextBoolean() ? 3 : 60);
            int prixFiche = 100 + 5 * r.nextInt(2000);
            int prixVente = r.nextInt(4) == 0 ? prixFiche + 5 * (r.nextInt(41) - 20) : prixFiche;
            int[] boites = new int[1];
            List<String> s = valider(detail, contenance, stockBoite, stockDetail, quantite, prixFiche, prixVente,
                    boites);
            String cas = "cas " + i + " : detail " + detail + ", contenance " + contenance + ", boites " + stockBoite
                    + ", details " + stockDetail + ", quantite " + quantite + " -> " + s;

            assertEquals(prixFiche != prixVente, s.contains(TachesInternes.PRIX_MODIFIE), cas);
            boolean ouverture = detail && stockDetail < quantite && stockDetail + stockBoite * contenance >= quantite;
            assertEquals(ouverture, s.contains(TachesInternes.DECONDITIONNEMENT), cas);
            if (ouverture) {
                int attendu = (int) Math.ceil((quantite - stockDetail) / (double) contenance);
                assertEquals(attendu, boites[0], cas);
                assertTrue(boites[0] <= stockBoite, "jamais plus de boites ouvertes que de boites en stock : " + cas);
                assertFalse(s.contains(TachesInternes.VENTE_STOCK_NUL), "boite ouverte = vente couverte : " + cas);
            } else {
                assertEquals(0, boites[0], cas);
            }
            boolean couverte = ouverture || stockDetail >= quantite;
            assertEquals(!couverte, s.contains(TachesInternes.VENTE_STOCK_NUL), cas);
            assertEquals(new HashSet<>(s).size(), s.size(), "jamais deux taches du meme type par ligne : " + cas);
            avecBoite += ouverture ? 1 : 0;
            forcees += couverte ? 0 : 1;
            prix += prixFiche != prixVente ? 1 : 0;
            rien += s.isEmpty() ? 1 : 0;
        }
        assertTrue(avecBoite > 500 && forcees > 500 && prix > 1000 && rien > 500,
                "jeux varies : " + avecBoite + " / " + forcees + " / " + prix + " / " + rien);
    }

    @Test
    void retardEtDelai() {
        Random r = new Random(15122026L);
        Date maintenant = new Date(1_800_000_000_000L);
        for (int i = 0; i < CAS; i++) {
            int delai = r.nextInt(5) == 0 ? 0 : r.nextInt(600);
            long age = (long) r.nextInt(800) * 60_000L + r.nextInt(60_000);
            Date cree = new Date(maintenant.getTime() - age);
            boolean retard = TachesInternes.enRetard(cree, maintenant, delai);
            assertEquals(age >= delai * 60_000L, retard, "age " + age + " ms, delai " + delai);
            /* monotone : en retard une fois, en retard plus tard ; pas en retard maintenant, pas en retard avant */
            Date plusTard = new Date(maintenant.getTime() + r.nextInt(3_600_000));
            if (retard) {
                assertTrue(TachesInternes.enRetard(cree, plusTard, delai));
            }
            if (!retard) {
                assertFalse(TachesInternes.enRetard(cree, new Date(maintenant.getTime() - r.nextInt(60_000)), delai));
            }
        }
        assertTrue(TachesInternes.enRetard(maintenant, maintenant, 0), "delai 0 : en retard tout de suite");
        assertFalse(TachesInternes.enRetard(maintenant, maintenant, 120));
        assertFalse(TachesInternes.enRetard(null, maintenant, 0));
        for (int i = 0; i < CAS; i++) {
            int v = r.nextInt(100_000) - 10_000;
            int attendu = v < 0 || v > TachesInternes.DELAI_MAX_MIN ? 120 : v;
            assertEquals(attendu, TachesInternes.delai(String.valueOf(v)), String.valueOf(v));
            assertEquals(attendu, TachesInternes.delai(" " + v + " "));
        }
        assertEquals(120, TachesInternes.delai(null));
        assertEquals(120, TachesInternes.delai(""));
        assertEquals(120, TachesInternes.delai("abc"));
        assertEquals(120, TachesInternes.delai("1.5"));
        assertEquals(0, TachesInternes.delai("0"));
        assertEquals(1, TachesInternes.delai("1"));
    }

    @Test
    void statutMontreEtTraitement() {
        String[] statuts = { TachesInternes.EN_ATTENTE, TachesInternes.FAITE };
        for (String st : statuts) {
            for (boolean close : new boolean[] { true, false }) {
                for (boolean annulee : new boolean[] { true, false }) {
                    String m = TachesInternes.statutMontre(st, close, annulee);
                    if (annulee) {
                        assertEquals(TachesInternes.ANNULEE, m);
                    } else if (!close) {
                        assertNull(m, "vente non close : tache cachee");
                    } else {
                        assertEquals(st, m);
                    }
                    assertEquals(TachesInternes.EN_ATTENTE.equals(st) && close && !annulee,
                            TachesInternes.peutTraiter(m), st + " " + close + " " + annulee);
                }
            }
        }
        assertEquals(TachesInternes.TOUTES, TachesInternes.filtreStatut(null));
        assertEquals(TachesInternes.TOUTES, TachesInternes.filtreStatut("x' OR 1=1"));
        assertEquals(TachesInternes.FAITE, TachesInternes.filtreStatut("FAITE"));
    }

    @Test
    void referencesUniques() {
        Random r = new Random(9L);
        Set<String> vues = new HashSet<>();
        Set<String> couples = new HashSet<>();
        for (int i = 0; i < CAS; i++) {
            String vente = Long.toString(Math.abs(r.nextLong()) % 5000);
            String produit = Long.toString(Math.abs(r.nextLong()) % 5000);
            String ref = TachesInternes.reference(vente, produit);
            assertEquals(couples.add(vente + "|" + produit), vues.add(ref), "une reference par couple");
            assertEquals(ref, TachesInternes.reference(vente, produit));
        }
        assertNotEquals(TachesInternes.reference("12", "3"), TachesInternes.reference("1", "23"));
        assertTrue(TachesInternes.reference("a", "b").length() <= 100);
    }

    /** Prix de la fiche lu sur le bouton (22/12) : signale si et seulement si la fiche n'a plus ce prix. */
    @Test
    void prixDeLaFicheChange() {
        Random r = new Random(22L);
        int changes = 0;
        for (int i = 0; i < CAS; i++) {
            Integer vu = r.nextInt(10) == 0 ? null : Integer.valueOf(r.nextInt(2000) * 5);
            Integer actuel = r.nextInt(10) == 0 ? null : r.nextBoolean() ? vu : Integer.valueOf(r.nextInt(2000) * 5);
            boolean attendu = vu != null && (actuel == null || actuel.intValue() != vu.intValue());
            assertEquals(attendu, TachesInternes.prixFicheChange(vu, actuel), vu + " / " + actuel);
            changes += attendu ? 1 : 0;
        }
        assertTrue(changes > 1000 && changes < CAS - 1000, "cas varies : " + changes);
        String m = TachesInternes.messagePrixChange(1500, 1800);
        assertTrue(m.contains("1800 au lieu de 1500") && m.contains("Rien n'a été fait"), m);
        assertTrue(TachesInternes.messagePrixChange(1500, null).contains("aucun prix"));
    }

    @Test
    void messagesRediges() {
        String m1 = TachesInternes.message(TachesInternes.DECONDITIONNEMENT, "DOLIPRANE", 2, null, null, 1,
                "DOLIPRANE D (12 vendus)", "Awa K", "V1");
        assertTrue(m1.contains("2 boîtes") && m1.contains("DOLIPRANE") && m1.contains("Awa K") && m1.contains("V1"),
                m1);
        String m2 = TachesInternes.message(TachesInternes.PRIX_MODIFIE, "X", 3, 1000, 1100, null, null, "B", "V2");
        assertTrue(m2.contains("1100") && m2.contains("1000") && m2.contains("3"), m2);
        String m3 = TachesInternes.message(TachesInternes.VENTE_STOCK_NUL, "Y", 4, null, null, 0, null, "C", "V3");
        assertTrue(m3.contains("quantité 4") && m3.contains("stock de 0"), m3);
        String m4 = TachesInternes.message(TachesInternes.DECONDITIONNEMENT, "Z", 1, null, null, 1, null, "C", "V4");
        assertTrue(m4.contains("1 boîte de Z") && !m4.contains("boîtes de"), m4);
    }
}
