package rest.service.impl.dci;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;
import rest.service.impl.dci.MiseAJourDci.Dci;
import rest.service.impl.dci.MiseAJourDci.Lien;
import rest.service.impl.dci.MiseAJourDci.Plan;
import rest.service.impl.dci.MiseAJourDci.Produit;
import rest.service.impl.dci.MiseAJourDci.Reconnu;

/**
 * Gestion DCI, bouton « Propositions Mayité » (interactions en local, 08/12) : chaque article propose (sans DCI,
 * reconnu par son CIP) doit apparaitre dans l'apercu, a mettre a jour vers la DCI proposee : DCI existante reprise (par
 * son code, sinon par son nom), sinon DCI a creer. Defaut du 09/12 : les lignes partaient sans code DCI et le calcul de
 * Gestion DCI les ignorait toutes (apercu vide).
 */
class PropositionsMayiteDciTest {

    @Test
    void chaqueArticleProposeEstAMettreAJourVersLaDciProposee() {
        List<Produit> produits = Arrays.asList(new Produit("F1", "ZZ SIROP", "1111111"),
                new Produit("F2", "ZZ COMPRIME", "2222222"), new Produit("F3", "ZZ GOUTTES", "3333333"),
                new Produit("F4", "ZZ AUTRE", "4444444"));
        List<Dci> dcis = Arrays.asList(new Dci("D1", "C-PARA", "Paracétamol", "enable", "2020-01-01"),
                new Dci("D2", "", "IBUPROFENE", "enable", "2020-01-01"));
        List<String[]> propositions = Arrays.asList(new String[] { "1111111", "ZZ SIROP", "PARACETAMOL" },
                new String[] { "2222222", "ZZ COMPRIME", "Ibuprofène" },
                new String[] { "3333333", "ZZ GOUTTES", "ZZ NOUVELLE DCI" });
        Plan plan = MiseAJourDci.calculer(MiseAJourDci.lignesPropositions(propositions), produits, dcis,
                Collections.<Lien> emptyList());
        Map<String, String> vers = new TreeMap<>();
        for (Reconnu r : plan.aModifier()) {
            vers.put(r.produit, r.dci.id == null ? "a creer : " + r.dci.nom : r.dci.id);
        }
        assertEquals("{F1=D1, F2=D2, F3=a creer : ZZ NOUVELLE DCI}", vers.toString(),
                "paracetamol repris (meme nom, accents et casse ignores), ibuprofene repris par son nom, nouvelle DCI creee");
    }

    /**
     * Cas tires au hasard (graine fixe) : tout article propose dont le CIP est connu est a mettre a jour, aucun autre.
     */
    @Test
    void auHasardToutArticleProposeEtRienQuEux() {
        Random rnd = new Random(20261209L);
        String[] noms = { "PARACETAMOL", "IBUPROFENE", "AMOXICILLINE", "METFORMINE", "ZZ DCI A", "ZZ DCI B" };
        for (int cas = 0; cas < 2000; cas++) {
            List<Produit> produits = new ArrayList<>();
            List<Dci> dcis = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                if (rnd.nextBoolean()) {
                    dcis.add(new Dci("D" + i, rnd.nextBoolean() ? "C" + i : "", noms[i], "enable", "2020-01-01"));
                }
            }
            List<String[]> propositions = new ArrayList<>();
            List<String> attendus = new ArrayList<>();
            int n = 1 + rnd.nextInt(12);
            for (int i = 0; i < n; i++) {
                String cip = String.valueOf(1000000 + cas * 20 + i);
                produits.add(new Produit("F" + i, "ART " + i, cip));
                if (rnd.nextInt(3) > 0) {
                    String nom = noms[rnd.nextInt(noms.length)];
                    propositions.add(new String[] { cip, "ART " + i, rnd.nextBoolean() ? nom.toLowerCase() : nom });
                    attendus.add("F" + i);
                }
            }
            if (propositions.isEmpty()) {
                continue;
            }
            Plan plan = MiseAJourDci.calculer(MiseAJourDci.lignesPropositions(propositions), produits, dcis,
                    Collections.<Lien> emptyList());
            List<String> obtenus = new ArrayList<>();
            for (Reconnu r : plan.aModifier()) {
                obtenus.add(r.produit);
                assertNotNull(r.dci, "cas " + cas);
                String propose = null;
                for (String[] p : propositions) {
                    if (r.produit.equals("F" + (Integer.parseInt(p[0]) - 1000000 - cas * 20))) {
                        propose = p[2];
                    }
                }
                assertEquals(MiseAJourDci.nomDci(propose), MiseAJourDci.nomDci(r.dci.nom), "cas " + cas);
                Dci base = null;
                for (Dci d : dcis) {
                    if (MiseAJourDci.nomDci(d.nom).equals(MiseAJourDci.nomDci(propose))) {
                        base = d;
                    }
                }
                if (base == null) {
                    assertNull(r.dci.id, "cas " + cas + " : DCI a creer");
                } else {
                    assertEquals(base.id, r.dci.id, "cas " + cas + " : DCI existante reprise");
                }
            }
            Collections.sort(obtenus);
            Collections.sort(attendus);
            assertEquals(attendus, obtenus, "cas " + cas);
            assertTrue(plan.lignes == propositions.size());
        }
    }
}
