package rest.service.fne;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Collections;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Corps B2C conforme a la procedure API de la DGI (champs obligatoires presents). */
public class RnePayloadTest {

    @Test
    public void champsObligatoiresPresents() {
        FneInvoice f = new FneInvoice();
        f.setTemplate("B2C");
        f.setPaymentMethod("cash");
        f.setClientCompanyName("CLIENT COMPTANT");
        f.setPointOfSale("1");
        f.setEstablishment("Officine");
        f.setItems(Collections.emptyList());
        JSONObject j = RneVenteService.payloadB2c(f);
        assertEquals("sale", j.getString("invoiceType"));
        assertEquals("B2C", j.getString("template"));
        assertEquals("cash", j.getString("paymentMethod"));
        assertFalse(j.getBoolean("isRne"));
        assertFalse(j.has("rne"));
        assertEquals("", j.getString("clientPhone"));
        assertEquals("", j.getString("clientEmail"));
        assertFalse(j.has("clientNcc"));
    }
}
