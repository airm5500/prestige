package rest.service.paiements;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Relecture de Codex du 27/12 : un paiement recu a la borne se cloture meme si la reference de l'operateur a moins de 4
 * caracteres ; aucun code n'est alors transmis.
 */
class CodeTransactionBorneTest {

    @Test
    void uneReferenceTropCourteNeDonneAucunCode() {
        assertEquals(JSONObject.NULL, PaiementsMobileService.codeTransaction("A12"));
        assertEquals(JSONObject.NULL, PaiementsMobileService.codeTransaction("--"));
        assertEquals(JSONObject.NULL, PaiementsMobileService.codeTransaction(null));
        assertEquals("AB12", PaiementsMobileService.codeTransaction("MP-ab.12"));
    }
}
