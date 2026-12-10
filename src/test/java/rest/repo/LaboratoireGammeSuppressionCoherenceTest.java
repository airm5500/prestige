package rest.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.AbstractEntity;
import dal.GammeProduit;
import dal.Laboratoire;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import javax.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Ecrans « Laboratoire produits » et « Gamme produits » : suppression (DELETE v1/laboratoireproduits/{id} et
 * v1/gammeproduits/{id}).
 * <p>
 * Test de COHERENCE sur 2 000 suppressions tirees au hasard (graine fixe) : ligne sans produit, ligne rattachee a 1 a
 * 40 produits, identifiant inconnu, nul, vide ou blanc, ligne deja supprimee. Regles : succes si et seulement si la
 * ligne existait et n'avait aucun produit ; un succes retire exactement cette ligne ; un refus ne change rien et donne
 * un message (avec le nombre de produits quand il y en a) ; la base ne refuse jamais rien a la validation (plus
 * d'erreur 500) ; deleteById rend 1 exactement quand la suppression a eu lieu.
 * </p>
 */
class LaboratoireGammeSuppressionCoherenceTest {

    private enum Cas {
        SANS_PRODUIT, RATTACHE, INCONNU, ID_VIDE, DEJA_SUPPRIME
    }

    private static int sansProduit(TableEssai.Table<?> table) {
        int n = 0;
        for (String k : table.lignes.keySet()) {
            n += table.rattachements.getOrDefault(k, 0) == 0 ? 1 : 0;
        }
        return n;
    }

    @SuppressWarnings({ "unchecked", "rawtypes" })
    @Test
    @DisplayName("2 000 suppressions : refus avant la base si des produits sont rattaches, sinon une ligne retiree")
    void deuxMilleSuppressions() {
        for (boolean gamme : new boolean[] { false, true }) {
            Random r = new Random(gamme ? 20261211L : 20261210L);
            TableEssai.Table<AbstractEntity> table = new TableEssai.Table<>(gamme);
            EntityManager em = TableEssai.em((TableEssai.Table) table);
            LaboratoireRepo labos = new LaboratoireRepo() {
                @Override
                protected EntityManager getEntityManager() {
                    return em;
                }
            };
            GammeProduitRepo gammes = new GammeProduitRepo() {
                @Override
                protected EntityManager getEntityManager() {
                    return em;
                }
            };
            List<String> supprimes = new ArrayList<>();
            Map<Cas, Integer> vus = new EnumMap<>(Cas.class);
            int suite = 0;
            for (int i = 0; i < 1000; i++) {
                /* la table garde une vingtaine de lignes, dont certaines rattachees a des produits */
                while (table.lignes.size() < 20 || sansProduit(table) < 8) {
                    suite++;
                    AbstractEntity e = gamme ? new GammeProduit().code("C" + suite).libelle("Gamme " + suite)
                            : new Laboratoire().libelle("Labo " + suite);
                    e.onPrePersist();
                    table.lignes.put(e.getId(), e);
                    table.rattachements.put(e.getId(),
                            sansProduit(table) >= 8 && r.nextInt(3) == 0 ? 1 + r.nextInt(40) : 0);
                }
                Cas cas = Cas.values()[r.nextInt(Cas.values().length)];
                if (cas == Cas.DEJA_SUPPRIME && supprimes.isEmpty()) {
                    cas = Cas.INCONNU;
                }
                String id;
                switch (cas) {
                case INCONNU:
                    id = UUID.randomUUID().toString();
                    break;
                case ID_VIDE:
                    id = new String[] { null, "", "  " }[r.nextInt(3)];
                    break;
                case DEJA_SUPPRIME:
                    id = supprimes.get(r.nextInt(supprimes.size()));
                    break;
                default: {
                    List<String> choix = new ArrayList<>();
                    for (String k : table.lignes.keySet()) {
                        if ((table.rattachements.getOrDefault(k, 0) > 0) == (cas == Cas.RATTACHE)) {
                            choix.add(k);
                        }
                    }
                    if (choix.isEmpty()) {
                        cas = Cas.INCONNU;
                        id = UUID.randomUUID().toString();
                    } else {
                        id = choix.get(r.nextInt(choix.size()));
                    }
                }
                }
                vus.merge(cas, 1, Integer::sum);
                String libelle = id != null && table.lignes.containsKey(id)
                        ? TableEssai.Table.libelle(table.lignes.get(id)) : null;
                int produits = id == null ? 0 : table.rattachements.getOrDefault(id, 0);
                Map<String, String> avant = new LinkedHashMap<>();
                table.lignes.forEach((k, v) -> avant.put(k, TableEssai.Table.libelle(v)));
                String libelleCas = (gamme ? "gamme" : "labo") + " cas " + i + " " + cas + " id=" + id + " produits="
                        + produits;

                boolean parDeleteById = r.nextBoolean() && id != null;
                boolean succes;
                String message = null;
                if (parDeleteById) {
                    int n = gamme ? gammes.deleteById(id) : labos.deleteById(id);
                    assertTrue(n == 0 || n == 1, libelleCas);
                    succes = n == 1;
                } else {
                    ResultatEnregistrement res = gamme ? gammes.retirer(id) : labos.retirer(id);
                    succes = res.isSucces();
                    message = res.getMessage();
                }
                table.valider(); // la base ne refuse rien

                boolean attendu = cas == Cas.SANS_PRODUIT;
                assertEquals(attendu, succes, libelleCas + " : " + message);
                Map<String, String> apres = new LinkedHashMap<>();
                table.lignes.forEach((k, v) -> apres.put(k, TableEssai.Table.libelle(v)));
                if (succes) {
                    avant.remove(id);
                    assertEquals(avant, apres, libelleCas + " : seule cette ligne est retiree");
                    supprimes.add(id);
                } else {
                    assertEquals(avant, apres, libelleCas + " : refus sans rien changer");
                    if (!parDeleteById) {
                        assertTrue(message != null && !message.trim().isEmpty(), libelleCas + " : refus explique");
                        if (cas == Cas.RATTACHE) {
                            assertTrue(
                                    message.contains(String.valueOf(produits) + " produit")
                                            && message.contains(libelle),
                                    libelleCas + " : message avec le nom et le nombre de produits : " + message);
                        }
                    }
                }
                assertFalse(succes && produits > 0, libelleCas);
            }
            for (Cas c : Cas.values()) {
                assertTrue(vus.getOrDefault(c, 0) > 80,
                        (gamme ? "gamme" : "labo") + " : cas " + c + " trop rares : " + vus);
            }
        }
    }
}
