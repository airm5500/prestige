package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.TiersPayantParams;
import dal.TCompteClientTiersPayant;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import dal.TTiersPayant;
import dal.TTypeVente;
import dal.TUser;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import javax.persistence.EntityManager;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import rest.service.PrixReferenceService;
import rest.service.SalesNetComputingService;
import rest.service.SalesService;
import rest.service.calculation.dto.PartLigneTp;
import rest.service.dto.SaisieReferenceCaisseParams;
import rest.service.impl.PrixReferenceServiceImpl;
import util.Constant;

/**
 * Retours du mobile du 25/12/2026 (points 1, 3 et 5), ressource et vrai service, base simulee : l'apercu est refuse
 * comme la marque quand une autre assurance passe deja en premier ; la marque rend les parts de la ligne ; un net
 * demande et non calcule est dit.
 */
class PrixReferencePremierMobileTest {

    private static final String VENTE = "v1";
    private static final String LIGNE = "d1";

    private final PrixReferenceRessource ressource = new PrixReferenceRessource();
    private TPreenregistrement vente;
    private TPreenregistrementDetail ligne;
    private int ecritures;
    private RuntimeException panneNet;
    private String motifNet;

    @BeforeEach
    void preparer() throws Exception {
        ReponsesSansServeur.installer();
        PrixReferenceServiceImpl service = new PrixReferenceServiceImpl();
        poser(service, "em", faux(EntityManager.class, (p, m, a) -> {
            if ("find".equals(m.getName())) {
                if (a[0] == TParameters.class) {
                    TParameters t = new TParameters();
                    t.setStrVALUE("1");
                    return t;
                }
                return LIGNE.equals(a[1]) ? ligne : null;
            }
            if ("merge".equals(m.getName())) {
                ecritures++;
                return a[0];
            }
            throw new UnsupportedOperationException(m.getName());
        }));
        poser(ressource, "prixReferenceService", (PrixReferenceService) service);
        poser(ressource, "salesService", faux(SalesService.class, (p, m, a) -> {
            if ("controleCalculNetAssurance".equals(m.getName())) {
                return motifNet;
            }
            if (panneNet != null) {
                throw panneNet;
            }
            return new JSONObject().put("success", true).put("data", new JSONObject().put("montantNet", 250));
        }));
        /* les parts dependent de l'assurance qui passe en premier : celle demandee, sinon celle marquee */
        poser(ressource, "salesNetComputingService", faux(SalesNetComputingService.class, (p, m, a) -> {
            List<PartLigneTp> l = new ArrayList<>();
            String premier = a[2] != null ? "c-" + a[2] : ligne.getTpPremierId();
            for (TPreenregistrementCompteClientTiersPayent v : vente
                    .getTPreenregistrementCompteClientTiersPayentCollection()) {
                TCompteClientTiersPayant c = v.getLgCOMPTECLIENTTIERSPAYANTID();
                int part = premier == null ? 500 : c.getLgCOMPTECLIENTTIERSPAYANTID().equals(premier) ? 1000 : 0;
                l.add(new PartLigneTp(c.getLgTIERSPAYANTID().getLgTIERSPAYANTID(), part, part));
            }
            return l;
        }));
        HttpSession session = faux(HttpSession.class, (p, m, a) -> new TUser());
        poser(ressource, "servletRequest", faux(HttpServletRequest.class, (p, m, a) -> session));
        vente(Constant.VENTE_ASSURANCE_ID, "is_Process", 2);
    }

    private void vente(String type, String statut, int assurances) {
        vente = new TPreenregistrement(VENTE);
        TTypeVente t = new TTypeVente();
        t.setLgTYPEVENTEID(type);
        vente.setLgTYPEVENTEID(t);
        vente.setStrSTATUT(statut);
        List<TPreenregistrementCompteClientTiersPayent> l = new ArrayList<>();
        for (int i = 1; i <= assurances; i++) {
            TTiersPayant tp = new TTiersPayant("tp" + i);
            tp.setStrNAME("ASSURANCE " + i);
            TCompteClientTiersPayant c = new TCompteClientTiersPayant();
            c.setLgCOMPTECLIENTTIERSPAYANTID("c-tp" + i);
            c.setLgTIERSPAYANTID(tp);
            c.setIntPRIORITY(i);
            TPreenregistrementCompteClientTiersPayent v = new TPreenregistrementCompteClientTiersPayent("l" + i);
            v.setLgCOMPTECLIENTTIERSPAYANTID(c);
            l.add(v);
        }
        vente.setTPreenregistrementCompteClientTiersPayentCollection(l);
        ligne = new TPreenregistrementDetail(LIGNE);
        ligne.setLgPREENREGISTREMENTID(vente);
        ecritures = 0;
    }

    private SaisieReferenceCaisseParams demande(String tp) {
        SaisieReferenceCaisseParams p = new SaisieReferenceCaisseParams();
        p.setTiersPayantId(tp);
        List<TiersPayantParams> l = new ArrayList<>();
        for (int i = 1; i <= vente.getTPreenregistrementCompteClientTiersPayentCollection().size(); i++) {
            l.add(new TiersPayantParams("c-tp" + i, 80, "B" + i));
        }
        p.setTierspayants(l);
        return p;
    }

    private static JSONObject corps(Response r) {
        return new JSONObject((String) r.getEntity());
    }

    @Test
    void apercuRefuseSiUneAutreAssurancePasseDejaEnPremier() {
        ligne.setTpPremierId("c-tp1");
        Response apercu = ressource.parts(VENTE, LIGNE, demande("tp2"));
        assertEquals(400, apercu.getStatus());
        JSONObject c = corps(apercu);
        assertFalse(c.getBoolean("success"));
        assertEquals("ASSURANCE 1 passe déjà en premier sur cette ligne : une seule assurance par ligne.",
                c.getString("msg"));
        assertFalse(c.has("parts"));
        assertFalse(c.has("avant"));
        assertEquals(c.toString(), corps(ressource.premier(VENTE, LIGNE, demande("tp2"))).toString());
        assertEquals("c-tp1", ligne.getTpPremierId());
        assertEquals(0, ecritures);
    }

    /**
     * Relecture Codex : nom et nom complet sont facultatifs ; sans eux, la marque d'une autre assurance tient aussi.
     */
    @Test
    void uneAssuranceSansNomEnPremierNEstPasRemplacee() {
        ligne.setTpPremierId("c-tp1");
        vente.getTPreenregistrementCompteClientTiersPayentCollection().iterator().next()
                .getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().setStrNAME(" ");
        Response pose = ressource.premier(VENTE, LIGNE, demande("tp2"));
        assertEquals("c-tp1", ligne.getTpPremierId());
        assertEquals(0, ecritures);
        assertEquals(400, pose.getStatus());
        assertEquals("Une autre assurance passe déjà en premier sur cette ligne : une seule assurance par ligne.",
                corps(pose).getString("msg"));
        assertEquals(corps(pose).toString(), corps(ressource.parts(VENTE, LIGNE, demande("tp2"))).toString());
    }

    @Test
    void apercuInchangeSansAutreAssuranceEnPremier() {
        for (String marque : new String[] { null, "c-tp2", "c-retiree-de-la-vente" }) {
            ligne.setTpPremierId(marque);
            Response r = ressource.parts(VENTE, LIGNE, demande("tp2"));
            assertEquals(200, r.getStatus(), "marque " + marque);
            assertEquals(2, corps(r).getJSONArray("parts").length());
        }
        assertEquals(0, ecritures);
    }

    @Test
    void laMarqueRendLesPartsEnregistrees() {
        JSONObject c = corps(ressource.premier(VENTE, LIGNE, demande("tp2")));
        assertTrue(c.getBoolean("success"));
        assertTrue(c.has("net"));
        assertTrue(c.has("parts"), "parts absentes de la reponse : " + c);
        assertEquals(corps(ressource.parts(VENTE, LIGNE, demande("tp2"))).getJSONArray("avant").toString(),
                c.getJSONArray("parts").toString());
        assertEquals(1000, c.getJSONArray("parts").getJSONObject(1).getInt("part"));
        assertEquals(0, c.getJSONArray("parts").getJSONObject(0).getInt("part"));
    }

    @Test
    void unNetNonCalculeEstDitSansDetailTechnique() {
        panneNet = new IllegalStateException("SELECT secret FROM table");
        JSONObject c = corps(ressource.premier(VENTE, LIGNE, demande("tp2")));
        assertTrue(c.getBoolean("success"), "la marque est posee, seul le net manque");
        assertFalse(c.has("net"));
        assertTrue(c.has("msgNet"), "ni net ni msgNet : " + c);
        assertFalse(c.getString("msgNet").isBlank());
        assertFalse(c.toString().contains("secret"));
        assertEquals("c-tp2", ligne.getTpPremierId());
    }

    @Test
    void leMotifDuControleRestePrioritaireEtRienSansTiersPayants() {
        motifNet = "motif du controle";
        assertEquals("motif du controle", corps(ressource.premier(VENTE, LIGNE, demande("tp2"))).getString("msgNet"));
        motifNet = null;
        panneNet = new IllegalStateException();
        SaisieReferenceCaisseParams sans = demande("tp2");
        sans.setTierspayants(List.of());
        JSONObject c = corps(ressource.premier(VENTE, LIGNE, sans));
        assertFalse(c.has("net"));
        assertFalse(c.has("msgNet"));
        assertEquals(0, c.getJSONArray("parts").length());
    }

    /**
     * Coherence des refus : l'apercu est refuse si et seulement si une AUTRE assurance de la vente est marquee. Les
     * montants sont simules ici ; ils sont compares sur le vrai moteur par test-mobile-parts-premier-2612.js.
     */
    @Test
    void apercuEtMarqueSaccordentSurDesMilliersDeCas() {
        Random h = new Random(26122026);
        int refus = 0;
        int poses = 0;
        for (int i = 0; i < 5000; i++) {
            int n = 1 + h.nextInt(4);
            vente(h.nextInt(6) == 0 ? "3" : Constant.VENTE_ASSURANCE_ID,
                    h.nextInt(6) == 0 ? Constant.STATUT_IS_CLOSED : "is_Process", n);
            int m = h.nextInt(6);
            String marque = m == 0 ? null : "c-tp" + m;
            ligne.setTpPremierId(marque);
            int voulu = 1 + h.nextInt(5);
            boolean autre = m >= 1 && m <= n && m != voulu;
            String cas = "assurances " + n + ", marque " + marque + ", voulue tp" + voulu;
            Response apercu = ressource.parts(VENTE, LIGNE, demande("tp" + voulu));
            assertEquals(autre ? 400 : 200, apercu.getStatus(), cas);
            assertEquals(0, ecritures, cas);
            assertEquals(marque, ligne.getTpPremierId(), cas);
            Response pose = ressource.premier(VENTE, LIGNE, demande("tp" + voulu));
            if (autre) {
                refus++;
                assertEquals(400, pose.getStatus(), cas);
                assertEquals(corps(pose).getString("msg"), corps(apercu).getString("msg"), cas);
            }
            if (pose.getStatus() == 200) {
                poses++;
                assertEquals(
                        corps(ressource.parts(VENTE, LIGNE, demande("tp" + voulu))).getJSONArray("avant").toString(),
                        corps(pose).getJSONArray("parts").toString(), cas);
                assertEquals(1, ecritures, cas);
            } else {
                assertEquals(marque, ligne.getTpPremierId(), cas);
                assertEquals(0, ecritures, cas);
            }
        }
        assertTrue(refus > 500 && poses > 500, refus + " refus, " + poses + " poses");
    }

    @SuppressWarnings("unchecked")
    private static <T> T faux(Class<T> type, InvocationHandler h) {
        return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] { type }, h);
    }

    private static void poser(Object cible, String champ, Object valeur) throws ReflectiveOperationException {
        Field f = cible.getClass().getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }
}
