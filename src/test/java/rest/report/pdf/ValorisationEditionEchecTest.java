package rest.report.pdf;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.ValorisationDTO;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import javax.ejb.ApplicationException;
import org.junit.jupiter.api.Test;
import rest.service.ProduitService;

/**
 * Edition de la valorisation quand le calcul echoue (page 500 constatee a ferke le 12/12 : etat vide sans eclatement
 * TVA, NullPointerException dans Stock.produireValorisation). Le PDF et l'Excel doivent s'arreter sur un message clair,
 * sans exception technique, et un etat complet doit passer sans changement.
 */
class ValorisationEditionEchecTest {

    private static ValorisationDTO complet() {
        ValorisationDTO o = new ValorisationDTO();
        o.setTvas(new ValorisationDTO());
        return o;
    }

    @Test
    void unEtatIncompletOuEnEchecEstRefuseAvecUnMessageClair() {
        ValorisationDTO sansTva = new ValorisationDTO();
        ValorisationDTO tvaEnEchec = new ValorisationDTO();
        tvaEnEchec.setTvas(ValorisationDTO.echec());
        ValorisationDTO detailNul = complet();
        detailNul.setDatas(null);
        for (ValorisationDTO o : new ValorisationDTO[] { null, ValorisationDTO.echec(), sansTva, tvaEnEchec,
                detailNul }) {
            ValorisationIndisponibleException e = assertThrows(ValorisationIndisponibleException.class,
                    () -> Stock.exigerEditable(o));
            assertEquals(ValorisationIndisponibleException.MESSAGE, e.getMessage());
        }
        ValorisationDTO ok = complet();
        assertSame(ok, Stock.exigerEditable(ok));
        assertTrue(ok.isEditable());
        assertFalse(ValorisationDTO.echec().isEditable());
    }

    @Test
    void lExceptionEstApplicativeEtRenduTelleQuelleParLeConteneur() {
        ApplicationException a = ValorisationIndisponibleException.class.getAnnotation(ApplicationException.class);
        assertTrue(a != null && a.rollback(),
                "@ApplicationException(rollback = true) : pas d'EJBException, pas de 500");
        assertTrue(RuntimeException.class.isAssignableFrom(ValorisationIndisponibleException.class));
    }

    /** ProduitService qui rend l'etat donne pour getValeurStockPdf et refuse tout autre appel. */
    private static ProduitService service(ValorisationDTO etat) {
        return (ProduitService) Proxy.newProxyInstance(ProduitService.class.getClassLoader(),
                new Class<?>[] { ProduitService.class }, (o, m, a) -> {
                    if ("getValeurStockPdf".equals(m.getName())) {
                        return etat;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
    }

    private static Stock stock(ValorisationDTO etat) throws Exception {
        Stock s = new Stock();
        Field f = Stock.class.getDeclaredField("produitService");
        f.setAccessible(true);
        f.set(s, service(etat));
        return s;
    }

    @Test
    void lExportExcelEtLeRapportPdfSArretentSurLeMessageSansNullPointer() throws Exception {
        for (ValorisationDTO etat : new ValorisationDTO[] { ValorisationDTO.echec(), new ValorisationDTO() }) {
            Stock s = stock(etat);
            for (int mode = 0; mode <= 3; mode++) {
                for (String type : new String[] { "0", "1", "2" }) {
                    int m = mode;
                    assertThrows(ValorisationIndisponibleException.class, () -> s.valorisationExcel(m, LocalDate.now(),
                            null, null, null, null, null, "1", type, "libelle"));
                    // PDF : meme chemin que l'impression et l'archivage automatique
                    java.lang.reflect.Method pdf = Stock.class.getDeclaredMethod("produireValorisation", Map.class,
                            int.class, LocalDate.class, String.class, String.class, String.class, String.class,
                            String.class, String.class, String.class, String.class, String.class);
                    pdf.setAccessible(true);
                    Map<String, Object> params = new HashMap<>();
                    java.lang.reflect.InvocationTargetException ite = assertThrows(
                            java.lang.reflect.InvocationTargetException.class, () -> pdf.invoke(s, params, m,
                                    LocalDate.now(), null, null, null, null, null, "1", type, "libelle", "x.pdf"));
                    assertTrue(ite.getCause() instanceof ValorisationIndisponibleException,
                            "PDF mode " + m + " type " + type + " : " + ite.getCause());
                }
            }
        }
    }

    @Test
    void leServletRepondUnePageLisibleSansDetailTechnique() throws Exception {
        // HttpServletResponse ne se simule pas ici (javax.servlet.http.Cookie exige ses ressources du serveur) : la
        // page
        // est verifiee seule, et le parcours complet par l'ecran l'est par le test e2e.
        String html = new ValorisationIndisponibleException().page();
        assertTrue(html.startsWith("<!DOCTYPE html>") && html.contains("charset=\"UTF-8\""), html);
        assertTrue(html.contains("La valorisation du stock n'a pas pu être calculée"), html);
        assertTrue(html.contains("Aucun document n'a été produit"), html);
        assertFalse(html.contains("Exception") || html.contains("at rest.") || html.contains("SQL"), html);
    }
}
