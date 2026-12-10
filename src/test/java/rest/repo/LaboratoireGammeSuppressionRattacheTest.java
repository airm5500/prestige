package rest.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.GammeProduit;
import dal.Laboratoire;
import javax.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Defaut preexistant releve le 09/12 : supprimer un laboratoire (ou une gamme) rattache a des produits supprimait la
 * ligne dans la transaction, puis la base la refusait a la validation (cle etrangere de t_famille) : erreur 500 a
 * l'ecran. Ecrit sur la methode d'origine (deleteById) pour echouer sur l'ancien code : la suppression doit etre
 * refusee AVANT la base (0 rendu, ligne gardee), et la validation ne doit rien refuser.
 */
class LaboratoireGammeSuppressionRattacheTest {

    @Test
    @DisplayName("Laboratoire rattache a 3 produits : refus, ligne gardee, aucune erreur de cle etrangere")
    void laboratoire() {
        TableEssai.Table<Laboratoire> table = new TableEssai.Table<>(false);
        Laboratoire l = new Laboratoire().libelle("ZZE2E LABO RATTACHE");
        l.onPrePersist();
        table.lignes.put(l.getId(), l);
        table.rattachements.put(l.getId(), 3);
        EntityManager em = TableEssai.em(table);
        LaboratoireRepo depot = new LaboratoireRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        assertEquals(0, depot.deleteById(l.getId()), "suppression refusee");
        table.valider();
        assertTrue(table.lignes.containsKey(l.getId()), "ligne gardee");
    }

    @Test
    @DisplayName("Gamme rattachee a 1 produit : refus, ligne gardee, aucune erreur de cle etrangere")
    void gamme() {
        TableEssai.Table<GammeProduit> table = new TableEssai.Table<>(true);
        GammeProduit g = new GammeProduit().code("ZZE2ER").libelle("ZZE2E GAMME RATTACHEE");
        g.onPrePersist();
        table.lignes.put(g.getId(), g);
        table.rattachements.put(g.getId(), 1);
        EntityManager em = TableEssai.em(table);
        GammeProduitRepo depot = new GammeProduitRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        assertEquals(0, depot.deleteById(g.getId()), "suppression refusee");
        table.valider();
        assertTrue(table.lignes.containsKey(g.getId()), "ligne gardee");
    }
}
