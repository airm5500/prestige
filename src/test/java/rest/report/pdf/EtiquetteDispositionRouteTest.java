package rest.report.pdf;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.itextpdf.text.pdf.PdfReader;
import com.itextpdf.text.pdf.parser.PdfTextExtractor;
import etiquetagepro.MoteurEtiquettes;
import etiquetagepro.disposition.ControleDisposition;
import etiquetagepro.disposition.Disposition;
import etiquetagepro.disposition.ElementEtiquette;
import etiquetagepro.disposition.Placement;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 20/12, point 5 : une etiquette personnalisee (Etiquettage Pro > Personnalisation) doit aussi servir aux
 * impressions de la route /Etiquete (apres une entree en stock, panier, ligne de la gestion des etiquettes), y compris
 * pour le code-barres classique. Sans disposition enregistree, le dessin d'origine reste a l'identique.
 */
class EtiquetteDispositionRouteTest {

    private static final long GRAINE = 20261220L;
    private static final String[] TYPES = { LabelSheetPdf.CODE_BARRES, LabelSheetPdf.QR, LabelSheetPdf.DATAMATRIX,
            LabelSheetPdf.QR_PLUS, LabelSheetPdf.DATAMATRIX_PLUS };
    private static final String[] MODELES = { LabelSheetPdf.MODELE_CARRE_38X21_2, LabelSheetPdf.MODELE_ARRONDI_38X21,
            LabelSheetPdf.MODELE_CARRE_38_1X21_2, LabelSheetPdf.MODELE_PERSONNALISE };
    private static final String[] GROSSISTES = { "LABOREX", "COPHARMED", "DPCI", "TEDIS", "UBIPHARM" };
    private static final String[] DESIGNATIONS = { "DOLIPRANE 1000MG CPR B/8", "AMOXICILLINE 500 GELULES",
            "SPASFON LYOC 80MG", "VITAMINE C UPSA 1G", "EFFERALGAN 500" };
    /* elements qu'on coche / decoche dans la personnalisation du code-barres */
    private static final ElementEtiquette[] TEXTES = { ElementEtiquette.PHARMACIE, ElementEtiquette.GROSSISTE,
            ElementEtiquette.DATE, ElementEtiquette.DESIGNATION, ElementEtiquette.CIP, ElementEtiquette.PRIX };

    /** Ancienne regle de la route (avant le 21/12), gardee pour les contre-tests. */
    private static LabelSheetPdf.SourceDisposition ancienneRegle(LabelSheetPdf.SourceDisposition enregistrees) {
        return (t, l, h) -> LabelSheetPdf.CODE_BARRES.equals(t) ? null : enregistrees.pour(t, l, h);
    }

    private static LabelSheetPdf.SheetFormat format(String modele, float l, float h) {
        Map<String, String> p = new HashMap<>();
        p.put(LabelSheetPdf.KEY_LARGEUR_MM, String.valueOf(l));
        p.put(LabelSheetPdf.KEY_HAUTEUR_MM, String.valueOf(h));
        return LabelSheetPdf.formatFor(modele, p::get);
    }

    /** Disposition proposee, avec certains elements decoches au hasard (comme a l'ecran). */
    private static Disposition dispositionAuHasard(Random r, String type, float l, float h,
            Map<ElementEtiquette, Boolean> coches) {
        Disposition d = Disposition.parDefaut(type, l, h);
        for (ElementEtiquette e : TEXTES) {
            Placement p = d.placement(e);
            boolean c = r.nextBoolean();
            if (p != null && p.isImprime()) {
                p.imprime(c);
            }
            coches.put(e, p != null && p.isImprime());
        }
        /* relu comme en base (JSON) */
        return Disposition.lire(d.json());
    }

    @Test
    void laRouteSuitLaDispositionEnregistreePourTousLesTypesCommeEtiquettageProSurDeNombreuxCas() {
        Random r = new Random(GRAINE);
        int codeBarresAvecDisposition = 0;
        for (int i = 0; i < 4000; i++) {
            String modele = MODELES[r.nextInt(MODELES.length)];
            float l = 20f + r.nextInt(400) / 10f, h = 12f + r.nextInt(250) / 10f;
            LabelSheetPdf.SheetFormat f = format(modele, l, h);
            float[] dim = LabelSheetPdf.dimension(f);
            Map<String, Disposition> base = new HashMap<>();
            for (String t : TYPES) {
                if (r.nextInt(3) > 0) {
                    base.put(Disposition.cle(t, dim[0], dim[1]),
                            dispositionAuHasard(r, t, dim[0], dim[1], new HashMap<>()));
                }
            }
            LabelSheetPdf.SourceDisposition enregistrees = (t, ll, hh) -> base.get(Disposition.cle(t, ll, hh));
            LabelSheetPdf.SourceDisposition route = RegleDisposition.route(enregistrees);
            String type = r.nextInt(10) == 0 ? "INCONNU" : TYPES[r.nextInt(TYPES.length)];
            Disposition attendue = base.get(Disposition.cle(type, dim[0], dim[1]));
            Disposition obtenue = MoteurEtiquettes.dispositionEffective(type, f, route);
            /* meme disposition que l'impression interne d'Etiquettage Pro */
            Disposition etiquettagePro = MoteurEtiquettes.dispositionEffective(type, f, enregistrees);
            String cas = "cas " + i + " " + type + " " + modele + " " + dim[0] + "x" + dim[1];
            if (attendue != null) {
                assertSame(attendue, obtenue, cas);
                if (LabelSheetPdf.CODE_BARRES.equals(type)) {
                    codeBarresAvecDisposition++;
                }
            } else if (LabelSheetPdf.QR_PLUS.equals(type) || LabelSheetPdf.DATAMATRIX_PLUS.equals(type)) {
                assertEquals(Disposition.parDefaut(type, dim[0], dim[1]).json().toString(), obtenue.json().toString(),
                        cas);
            } else {
                /* sans disposition enregistree : dessin d'origine */
                assertNull(obtenue, cas);
            }
            assertEquals(etiquettagePro == null ? null : etiquettagePro.json().toString(),
                    obtenue == null ? null : obtenue.json().toString(), cas);
        }
        assertTrue(codeBarresAvecDisposition > 500, "cas code-barres avec disposition : " + codeBarresAvecDisposition);
    }

    private static LabelSheetPdf.LabelData etiquette(Random r, int n, boolean panier) {
        String grossiste = GROSSISTES[r.nextInt(GROSSISTES.length)];
        String cip = r.nextBoolean() ? String.valueOf(1000000 + r.nextInt(8999999))
                : "34009" + (10000000 + r.nextInt(89999999));
        String prix = (r.nextInt(50) * 250 + (r.nextBoolean() ? 0 : 100)) + " CFA";
        String date = String.format("%02d/%02d/2026", 1 + r.nextInt(28), 1 + r.nextInt(12));
        LabelSheetPdf.LabelData d = new LabelSheetPdf.LabelData("PHCIE ESSAI " + n, panier ? "" : grossiste,
                DESIGNATIONS[r.nextInt(DESIGNATIONS.length)], cip, prix, date);
        if (panier) {
            /* panier et ligne de la gestion des etiquettes : grossiste habituel du produit */
            d.grossisteProduit(grossiste);
        }
        if (r.nextInt(4) == 0) {
            d.mention("RAYON " + r.nextInt(9));
        }
        return d;
    }

    private static byte[] pdf(List<LabelSheetPdf.LabelData> labels, LabelSheetPdf.SheetFormat f,
            LabelSheetPdf.SourceDisposition s) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        LabelSheetPdf.write(o, labels, 1, f, s);
        return o.toByteArray();
    }

    private static String texte(byte[] pdf) throws Exception {
        PdfReader lecteur = new PdfReader(pdf);
        try {
            return PdfTextExtractor.getTextFromPage(lecteur, 1);
        } finally {
            lecteur.close();
        }
    }

    private static byte[] contenu(byte[] pdf) throws Exception {
        PdfReader lecteur = new PdfReader(pdf);
        try {
            return lecteur.getPageContent(1);
        } finally {
            lecteur.close();
        }
    }

    /** Defaut du 20/12 : grossiste decoche dans la personnalisation du code-barres, la route l'imprimait encore. */
    @Test
    void grossisteDecocheAbsentDuPdfDeLaRoute() throws Exception {
        LabelSheetPdf.SheetFormat f = format(LabelSheetPdf.MODELE_CARRE_38X21_2, 38f, 21.2f);
        Disposition d = Disposition.parDefaut(LabelSheetPdf.CODE_BARRES, 38f, 21.2f);
        d.placement(ElementEtiquette.GROSSISTE).imprime(false);
        Disposition enBase = Disposition.lire(d.json());
        LabelSheetPdf.SourceDisposition enregistrees = (t, l, h) -> Disposition.cle(t, l, h).equals(enBase.cle())
                ? enBase : null;
        LabelSheetPdf.LabelData e = new LabelSheetPdf.LabelData("PHCIE ESSAI", "COPHARMED", "DOLIPRANE 1000MG",
                "3400930000014", "1 250 CFA", "21/12/2026");
        String t = texte(pdf(Collections.singletonList(e), f, RegleDisposition.route(enregistrees)));
        assertFalse(t.contains("COPHARMED"), t);
        assertTrue(t.contains("21/12/2026") && t.contains("1 250 CFA") && t.contains("3400930000014"), t);
        /* l'ancienne regle l'imprimait (dessin d'origine « grossiste - date ») */
        assertTrue(texte(pdf(Collections.singletonList(e), f, ancienneRegle(enregistrees))).contains("COPHARMED"));
    }

    @Test
    void elementsCochesEtDecochesRespectesSurDeNombreusesEtiquettes() throws Exception {
        Random r = new Random(GRAINE + 1);
        String[] modeles = { LabelSheetPdf.MODELE_CARRE_38X21_2, LabelSheetPdf.MODELE_ARRONDI_38X21,
                LabelSheetPdf.MODELE_CARRE_38_1X21_2 };
        int grossisteDecoche = 0, grossisteCoche = 0;
        for (int i = 0; i < 1200; i++) {
            LabelSheetPdf.SheetFormat f = format(modeles[r.nextInt(modeles.length)], 38f, 21.2f);
            float[] dim = LabelSheetPdf.dimension(f);
            Map<ElementEtiquette, Boolean> coches = new HashMap<>();
            Disposition d = dispositionAuHasard(r, LabelSheetPdf.CODE_BARRES, dim[0], dim[1], coches);
            LabelSheetPdf.SourceDisposition enregistrees = (t, l,
                    h) -> LabelSheetPdf.CODE_BARRES.equals(t) && Disposition.cle(t, l, h).equals(d.cle()) ? d : null;
            boolean panier = r.nextBoolean();
            LabelSheetPdf.LabelData e = etiquette(r, i, panier);
            String t = texte(pdf(Collections.singletonList(e), f, RegleDisposition.route(enregistrees)));
            Map<ElementEtiquette, String> v = e.valeurs();
            String cas = "cas " + i + " " + coches + " panier=" + panier + " -> " + t;
            for (ElementEtiquette el : TEXTES) {
                String attendu = v.get(el);
                if (el == ElementEtiquette.DESIGNATION) {
                    attendu = attendu.split(" ")[0];
                }
                if (el == ElementEtiquette.CIP && !coches.get(el)) {
                    /* le CIP reste dans le texte s'il est ailleurs (jamais : le code-barres n'a pas de texte) */
                    assertFalse(t.contains(attendu), cas);
                    continue;
                }
                assertEquals(coches.get(el), t.contains(attendu), el + " " + cas);
            }
            if (coches.get(ElementEtiquette.GROSSISTE)) {
                grossisteCoche++;
            } else {
                grossisteDecoche++;
            }
            /* la mention libre n'est pas cochee par defaut dans la personnalisation */
            if (e.getMention() != null) {
                assertFalse(t.contains(e.getMention()), cas);
            }
        }
        assertTrue(grossisteCoche > 200 && grossisteDecoche > 200, grossisteCoche + " / " + grossisteDecoche);
    }

    @Test
    void sansDispositionLeDessinDOrigineEstIdentiqueOctetParOctet() throws Exception {
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 300; i++) {
            LabelSheetPdf.SheetFormat f = format(MODELES[r.nextInt(MODELES.length)], 38f, 21.2f);
            List<LabelSheetPdf.LabelData> labels = new ArrayList<>();
            int n = 1 + r.nextInt(70);
            for (int k = 0; k < n; k++) {
                labels.add(etiquette(r, k, r.nextBoolean()));
            }
            LabelSheetPdf.SourceDisposition aucune = (t, l, h) -> null;
            byte[] nouveau = pdf(labels, f, RegleDisposition.route(aucune));
            byte[] ancien = pdf(labels, f, ancienneRegle(aucune));
            assertArrayEquals(contenu(ancien), contenu(nouveau), "cas " + i);
            assertEquals(texte(ancien), texte(nouveau), "cas " + i);
        }
    }

    @Test
    void qrEtDataMatrixInchanges() throws Exception {
        Random r = new Random(GRAINE + 3);
        for (int i = 0; i < 300; i++) {
            LabelSheetPdf.SheetFormat f = format(LabelSheetPdf.MODELE_CARRE_38X21_2, 38f, 21.2f);
            float[] dim = LabelSheetPdf.dimension(f);
            String type = r.nextBoolean() ? LabelSheetPdf.QR : LabelSheetPdf.DATAMATRIX;
            Map<String, Disposition> base = new HashMap<>();
            if (r.nextBoolean()) {
                base.put(Disposition.cle(type, dim[0], dim[1]),
                        dispositionAuHasard(r, type, dim[0], dim[1], new HashMap<>()));
            }
            LabelSheetPdf.SourceDisposition enregistrees = (t, l, h) -> base.get(Disposition.cle(t, l, h));
            List<LabelSheetPdf.LabelData> labels = new ArrayList<>();
            for (int k = 0; k < 1 + r.nextInt(10); k++) {
                LabelSheetPdf.LabelData e = etiquette(r, k, r.nextBoolean());
                e.code2D(type, Gs1.brute("3400930000014", java.time.LocalDate.of(2028, 1 + r.nextInt(12), 1),
                        "L" + r.nextInt(9999), e.getCip()), "L1", "01/01/2028");
                labels.add(e);
            }
            assertArrayEquals(contenu(pdf(labels, f, ancienneRegle(enregistrees))),
                    contenu(pdf(labels, f, RegleDisposition.route(enregistrees))), "cas " + i);
        }
    }

    @Test
    void dispositionProposeeDuCodeBarresLisibleSurLesPlanchesDuPoste() {
        for (String m : new String[] { LabelSheetPdf.MODELE_CARRE_38X21_2, LabelSheetPdf.MODELE_ARRONDI_38X21,
                LabelSheetPdf.MODELE_CARRE_38_1X21_2 }) {
            float[] dim = LabelSheetPdf.dimension(format(m, 38f, 21.2f));
            ControleDisposition.Resultat res = ControleDisposition
                    .controler(Disposition.parDefaut(LabelSheetPdf.CODE_BARRES, dim[0], dim[1]));
            assertTrue(res.valide(), m);
        }
    }

    /**
     * Contre-verification du 21/12 (point 7.1) : la route lit chaque disposition une seule fois par impression (type et
     * dimension), presente ou absente, et non une fois par exemplaire (une requete SQL chacune).
     */
    @Test
    void uneSeuleLectureParTypeEtDimensionQuelQueSoitLeNombreDEtiquettes() throws Exception {
        Random r = new Random(GRAINE + 4);
        for (int i = 0; i < 60; i++) {
            LabelSheetPdf.SheetFormat f = format(MODELES[r.nextInt(MODELES.length)], 38f, 21.2f);
            float[] dim = LabelSheetPdf.dimension(f);
            Map<String, Disposition> base = new HashMap<>();
            if (r.nextBoolean()) {
                base.put(Disposition.cle(LabelSheetPdf.CODE_BARRES, dim[0], dim[1]),
                        dispositionAuHasard(r, LabelSheetPdf.CODE_BARRES, dim[0], dim[1], new HashMap<>()));
            }
            Map<String, Integer> lectures = new HashMap<>();
            LabelSheetPdf.SourceDisposition enregistrees = (t, l, h) -> {
                lectures.merge(Disposition.cle(t, l, h), 1, Integer::sum);
                return base.get(Disposition.cle(t, l, h));
            };
            List<LabelSheetPdf.LabelData> labels = new ArrayList<>();
            int n = 2 + r.nextInt(200);
            for (int k = 0; k < n; k++) {
                LabelSheetPdf.LabelData e = etiquette(r, k, r.nextBoolean());
                if (r.nextInt(3) == 0) {
                    e.code2D(LabelSheetPdf.QR,
                            Gs1.brute("3400930000014", java.time.LocalDate.of(2028, 1, 1), "L1", e.getCip()), "L1",
                            "01/01/2028");
                }
                labels.add(e);
            }
            byte[] avecCache = pdf(labels, f, RegleDisposition.route(enregistrees));
            for (Map.Entry<String, Integer> x : lectures.entrySet()) {
                assertEquals(1, x.getValue().intValue(), "cas " + i + " " + n + " etiquettes, " + x.getKey());
            }
            /* meme PDF que sans memorisation */
            assertArrayEquals(contenu(pdf(labels, f, (t, l, h) -> base.get(Disposition.cle(t, l, h)))),
                    contenu(avecCache), "cas " + i);
        }
    }
}
