package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TGrossiste;
import dal.TFamilleGrossiste;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Interblocages du 10/12 (essai de charge a 15 postes) : la suggestion par quantites vendues ecrit ses lignes en fin de
 * transaction, chaque ligne verrouillant la fiche de son produit. Les caisses verrouillent les fiches dans l'ordre de
 * leur identifiant (TreeSet de MvtProduitServiceImpl.verrouillerArticles) ; la suggestion les prenait grossiste par
 * grossiste, dans l'ordre d'une table de hachage. Regles : les lignes sont ecrites dans l'ordre des identifiants de
 * produit, tous grossistes confondus (meme ordre que le TreeSet des caisses), sans en perdre ni en ajouter. Puis (essai
 * rejoue apres V8.4.8) : une transaction par produit (EcritureSuggestionLots) ; chaque groupe ecrit ne contient qu'un
 * produit, chaque produit n'est que dans un groupe, et les groupes rendent les lignes dans le meme ordre.
 */
class OrdreEcritureSuggestionTest {

    private static final long GRAINE = 20261210L;

    private static String identifiant(Random r) {
        // identifiants de Prestige : chiffres de longueurs variees, parfois lettres (identifiants generes)
        String chiffres = Long.toString(Math.abs(r.nextLong()) % 1_000_000_000_000L);
        switch (r.nextInt(4)) {
        case 0:
            return chiffres;
        case 1:
            return "0" + chiffres;
        case 2:
            return chiffres.substring(0, Math.max(1, chiffres.length() - r.nextInt(5)));
        default:
            return Integer.toString(r.nextInt(50)) + (char) ('A' + r.nextInt(26)) + chiffres;
        }
    }

    @Test
    @DisplayName("lignes ecrites dans l'ordre des produits, tous grossistes confondus, ni perdues ni ajoutees")
    void ordreDesProduits() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 3000; cas++) {
            int nbGrossistes = 1 + r.nextInt(4);
            List<TGrossiste> grossistes = new ArrayList<>();
            List<String> suggestions = new ArrayList<>();
            for (int g = 0; g < nbGrossistes; g++) {
                grossistes.add(new TGrossiste("G" + r.nextInt(1000) + "-" + g));
                suggestions.add("S" + g);
            }
            int n = r.nextInt(60);
            List<SuggestionImpl.LigneAEcrire> lignes = new ArrayList<>();
            Map<String, Integer> quantiteAttendue = new HashMap<>();
            for (int i = 0; i < n; i++) {
                int g = r.nextInt(nbGrossistes);
                String id = identifiant(r);
                int qte = r.nextInt(3) == 0 ? 0 : 1 + r.nextInt(40);
                // un meme produit peut figurer chez deux grossistes, jamais deux fois chez le meme
                String cle = id + "|" + grossistes.get(g).getLgGROSSISTEID();
                if (quantiteAttendue.containsKey(cle)) {
                    continue;
                }
                quantiteAttendue.put(cle, qte);
                lignes.add(new SuggestionImpl.LigneAEcrire(suggestions.get(g), new TFamille(id), grossistes.get(g), qte,
                        Collections.emptyMap()));
            }
            Collections.shuffle(lignes, r);
            List<SuggestionImpl.LigneAEcrire> avant = new ArrayList<>(lignes);

            List<SuggestionImpl.LigneAEcrire> triees = SuggestionImpl.ordreEcriture(lignes);

            // ni perdue ni ajoutee : memes objets, memes quantites, meme suggestion
            assertEquals(lignes.size(), triees.size(), "cas " + cas);
            Map<SuggestionImpl.LigneAEcrire, Boolean> vues = new IdentityHashMap<>();
            for (SuggestionImpl.LigneAEcrire l : triees) {
                assertTrue(vues.put(l, Boolean.TRUE) == null, "ligne ecrite deux fois, cas " + cas);
                assertEquals(quantiteAttendue.get(l.famille.getLgFAMILLEID() + "|" + l.grossiste.getLgGROSSISTEID()),
                        Integer.valueOf(l.quantite), "cas " + cas);
                assertEquals(suggestions.get(grossistes.indexOf(l.grossiste)), l.suggestion, "cas " + cas);
            }
            assertEquals(avant, lignes, "la liste recue n'est pas modifiee, cas " + cas);
            // ordre des produits : celui du TreeSet des caisses, puis grossiste
            List<String> produits = new ArrayList<>();
            for (int i = 0; i < triees.size(); i++) {
                produits.add(triees.get(i).famille.getLgFAMILLEID());
                if (i > 0) {
                    SuggestionImpl.LigneAEcrire a = triees.get(i - 1);
                    SuggestionImpl.LigneAEcrire b = triees.get(i);
                    int c = a.famille.getLgFAMILLEID().compareTo(b.famille.getLgFAMILLEID());
                    assertTrue(c < 0
                            || (c == 0 && a.grossiste.getLgGROSSISTEID().compareTo(b.grossiste.getLgGROSSISTEID()) < 0),
                            "ordre rompu, cas " + cas);
                }
            }
            List<String> ordreCaisses = new ArrayList<>(new TreeSet<>(produits));
            List<String> distincts = new ArrayList<>();
            produits.stream().distinct().forEach(distincts::add);
            assertEquals(ordreCaisses, distincts, "ordre different de celui des caisses, cas " + cas);
            // une transaction par produit
            List<List<SuggestionImpl.LigneAEcrire>> groupes = SuggestionImpl.parProduit(triees);
            List<SuggestionImpl.LigneAEcrire> remises = new ArrayList<>();
            Set<String> produitsVus = new HashSet<>();
            for (List<SuggestionImpl.LigneAEcrire> groupe : groupes) {
                assertTrue(!groupe.isEmpty(), "groupe vide, cas " + cas);
                String f = groupe.get(0).famille.getLgFAMILLEID();
                assertTrue(groupe.stream().allMatch(l -> l.famille.getLgFAMILLEID().equals(f)),
                        "deux produits dans une meme transaction, cas " + cas);
                assertTrue(produitsVus.add(f), "un produit dans deux transactions, cas " + cas);
                remises.addAll(groupe);
            }
            assertEquals(triees, remises, "groupes : lignes perdues, ajoutees ou deplacees, cas " + cas);
            assertEquals(distincts.size(), groupes.size(), "cas " + cas);
        }
    }

    @Test
    @DisplayName("ligne par identifiants : memes valeurs, couples actifs du seul produit, null si lecture groupee en echec")
    void ligneParIdentifiants() {
        Random r = new Random(GRAINE + 1);
        String[] statuts = { "enable", "disable", "delete" };
        for (int cas = 0; cas < 3000; cas++) {
            TFamille famille = new TFamille(identifiant(r));
            TGrossiste grossiste = new TGrossiste("G" + r.nextInt(100));
            int qte = r.nextInt(50);
            Map<String, List<TFamilleGrossiste>> couples = null;
            List<String> attendus = null;
            if (r.nextInt(5) != 0) {
                couples = new HashMap<>();
                attendus = new ArrayList<>();
                for (String produit : new String[] { famille.getLgFAMILLEID(), "AUTRE" + cas }) {
                    List<TFamilleGrossiste> liste = new ArrayList<>();
                    int nb = r.nextInt(4);
                    for (int i = 0; i < nb; i++) {
                        TFamilleGrossiste c = new TFamilleGrossiste(produit + "-c" + i);
                        c.setStrSTATUT(statuts[r.nextInt(3)]);
                        liste.add(c);
                        if (produit.equals(famille.getLgFAMILLEID()) && "enable".equals(c.getStrSTATUT())) {
                            attendus.add(c.getLgFAMILLEGROSSISTEID());
                        }
                    }
                    if (nb > 0 || r.nextBoolean()) {
                        couples.put(produit, liste);
                    }
                }
            }
            boolean dejaCree = r.nextBoolean();
            EcritureSuggestionLots.Ligne l = SuggestionImpl.ligneParIdentifiants(
                    new SuggestionImpl.LigneAEcrire("S" + cas, famille, grossiste, qte, couples), dejaCree);
            assertEquals("S" + cas, l.suggestionId, "cas " + cas);
            assertEquals(dejaCree, l.enteteDejaCree, "cas " + cas);
            assertEquals("is_Process", l.statutEntete, "cas " + cas);
            assertEquals(famille.getLgFAMILLEID(), l.familleId, "cas " + cas);
            assertEquals(grossiste.getLgGROSSISTEID(), l.grossisteId, "cas " + cas);
            assertEquals(qte, l.quantite, "cas " + cas);
            assertEquals(attendus, l.couplesActifs, "cas " + cas);
        }
    }
}
