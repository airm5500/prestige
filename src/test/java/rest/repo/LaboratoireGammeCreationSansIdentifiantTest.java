package rest.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import dal.GammeProduit;
import dal.Laboratoire;
import dal.enumeration.Statut;
import javax.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Defaut du 09/12 (domain9, base de code d791dc7ab) : POST v1/laboratoireproduits avec {"libelle":"..."} repondait «
 * succes » sans rien enregistrer. L'entite tire un identifiant a sa construction ; sans « id » dans le JSON, le depot
 * le prenait pour une modification d'une ligne inexistante. Meme chose pour POST v1/gammeproduits. Ecrit sur la methode
 * d'origine (saveOrUpdate) pour echouer sur l'ancien code.
 */
class LaboratoireGammeCreationSansIdentifiantTest {

    @Test
    @DisplayName("{\"libelle\":\"...\"} sans identifiant : une ligne creee, active, au bon libelle")
    void laboratoire() {
        TableEssai.Table<Laboratoire> table = new TableEssai.Table<>(false);
        EntityManager em = TableEssai.em(table);
        LaboratoireRepo depot = new LaboratoireRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        Laboratoire rendu = depot.saveOrUpdate(new Laboratoire().libelle("ZZE2E LABO SANS ID"));
        assertNotNull(rendu, "reponse « succes »");
        table.valider();
        assertEquals(1, table.lignes.size(), "une ligne en base");
        Laboratoire ligne = table.lignes.values().iterator().next();
        assertEquals("ZZE2E LABO SANS ID", ligne.getLibelle());
        assertEquals(Statut.ENABLE, ligne.getStatus());
        assertEquals(rendu.getId(), ligne.getId(), "la ligne rendue est celle de la base");
    }

    @Test
    @DisplayName("{\"code\":\"...\",\"libelle\":\"...\"} sans identifiant : une gamme creee")
    void gamme() {
        TableEssai.Table<GammeProduit> table = new TableEssai.Table<>(true);
        EntityManager em = TableEssai.em(table);
        GammeProduitRepo depot = new GammeProduitRepo() {
            @Override
            protected EntityManager getEntityManager() {
                return em;
            }
        };
        GammeProduit rendu = depot.saveOrUpdate(new GammeProduit().code("ZZE2E1").libelle("ZZE2E GAMME SANS ID"));
        assertNotNull(rendu, "reponse « succes »");
        table.valider();
        assertEquals(1, table.lignes.size(), "une ligne en base");
        assertEquals(rendu.getId(), table.lignes.keySet().iterator().next());
    }
}
