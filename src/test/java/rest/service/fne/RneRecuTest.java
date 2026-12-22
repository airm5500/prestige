package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Date;
import java.util.List;
import java.util.stream.Collectors;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Contenu du recu RNE : certifie (numero, montant, QR) ou provisoire (mention, jamais de QR). */
class RneRecuTest {

    private static RneRecu.Donnees donnees(boolean certifie) {
        RneRecu.Donnees d = new RneRecu.Donnees();
        d.certifie = certifie;
        d.reference = certifie ? "2114866J26003329343" : null;
        d.qrUrl = certifie ? "https://www.services.fne.dgi.gouv.ci/fr/verification/abc" : null;
        d.idTransaction = "0022207739";
        d.etablissement = "PHARMACIE ESSAI";
        d.ncc = "2114866J";
        d.date = new Date(0);
        d.montant = 1234565;
        d.ticketCaisse = "442733";
        d.moyenPaiement = "cash";
        return d;
    }

    private static String texte(RneRecu r) {
        return r.getLignes().stream().map(l -> l.texte).collect(Collectors.joining("\n"));
    }

    @Test
    void recuCertifie() {
        RneRecu r = new RneRecu(donnees(true));
        String t = texte(r);
        assertTrue(t.startsWith(RneRecu.TITRE));
        assertTrue(t.contains("RECU No : 2114866J26003329343"));
        assertTrue(t.contains("MONTANT : 1 234 565 XOF"), t);
        assertTrue(t.contains("TICKET DE CAISSE : 442733"));
        assertTrue(t.contains("MODE DE PAIEMENT : ESPECES"));
        assertTrue(t.contains("NCC : 2114866J"));
        assertTrue(r.aUnQr());
        assertTrue(r.image(204).getHeight() > 200);
    }

    @Test
    void recuProvisoireSansQr() {
        RneRecu r = new RneRecu(donnees(false));
        String t = texte(r);
        assertTrue(t.startsWith(RneRecu.TITRE_PROVISOIRE));
        assertTrue(t.contains(RneRecu.MENTION_PROVISOIRE));
        assertFalse(t.contains("RECU No"));
        assertFalse(t.contains("ID TRANSACTION"));
        assertFalse(r.aUnQr());
    }

    @Test
    void duplicata() {
        RneRecu.Donnees d = donnees(true);
        d.duplicata = true;
        List<RneRecu.Ligne> l = RneRecu.lignes(d);
        assertEquals("DUPLICATA", l.get(1).texte);
    }

    @Test
    void simulationRendUneLigneParArticleEtHorsLigneEchoue() {
        String payload = new JSONObject().put("items",
                new JSONArray().put(new JSONObject().put("quantity", 3)).put(new JSONObject().put("quantity", 1)))
                .toString();
        RneVenteService.Reponse ok = RneVenteService.simuler("ok", payload, "x");
        assertTrue(ok.ok);
        JSONObject j = new JSONObject(ok.corps);
        assertEquals(2, j.getJSONObject("invoice").getJSONArray("items").length());
        assertEquals(3, j.getJSONObject("invoice").getJSONArray("items").getJSONObject(0).getInt("quantity"));
        assertFalse(RneVenteService.simuler("horsligne", payload, "x").ok);
    }

    @Test
    void montantPayeEstLeNetArrondi() {
        assertEquals(0, RneVenteService.montantPaye(null));
        assertEquals(0, RneVenteService.montantPaye(-50));
        assertEquals(1235, RneVenteService.montantPaye(1234));
    }
}
