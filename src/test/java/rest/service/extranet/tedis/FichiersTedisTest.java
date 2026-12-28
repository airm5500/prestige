package rest.service.extranet.tedis;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.extranet.commun.ExtranetException;
import rest.service.extranet.commun.FauxExtranet.Reponse;
import rest.service.extranet.commun.FauxTedis;

/**
 * Fichiers TXT et CSV d'un BL TEDIS. Rapprochement : 150 BL inventes, passes dans le programme public du site TEDIS le
 * 27/12 ; le fichier de Prestige doit etre le meme, octet pour octet.
 */
class FichiersTedisTest {

    @Test
    void memesFichiersQueLeSite() throws Exception {
        JSONArray cas;
        try (InputStream in = getClass().getResourceAsStream("/extranet/tedis-bl-attendus-2712.json")) {
            cas = new JSONArray(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }
        assertEquals(150, cas.length());
        for (int i = 0; i < cas.length(); i++) {
            JSONObject c = cas.getJSONObject(i);
            for (String f : new String[] { "TXT", "CSV" }) {
                assertEquals(c.getString(f), FichiersTedis.contenu(c.getJSONArray("lignes"), f), f + ", BL " + i);
            }
        }
    }

    @Test
    void parLeTransport() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            f.operation("en_ligne_bl_detail", p -> Long.valueOf(987).equals(p.getLong("p_facture_id"))
                    ? Reponse.json("[{\"cip1\":\"3400000000012\",\"designation\":\"ÉTUI\",\"prix_cession_ht\":795.5,"
                            + "\"quantite\":12,\"taux_tva\":0.18,\"prix_public_ttc\":1175,\"numero_lot\":\"L1\","
                            + "\"date_peremption\":\"2028-05-31\",\"quantite_gratuite\":2}]")
                    : Reponse.json("[]"));
            assertEquals("1;3400000000012;795.5;12;18;1175;L1;20280531;ÉTUI;2\r\n",
                    new String(FichiersTedis.fichier(f.transport(), "987", "CSV"), StandardCharsets.UTF_8));
            /* jamais un fichier vide ou tronque */
            assertTrue(assertThrows(ExtranetException.class, () -> FichiersTedis.fichier(f.transport(), "1", "CSV"))
                    .getMessage().contains("aucune ligne"));
            assertThrows(ExtranetException.class,
                    () -> FichiersTedis.contenu(new JSONArray("[{\"designation\":\"X\"}]"), "TXT"));
        }
    }
}
