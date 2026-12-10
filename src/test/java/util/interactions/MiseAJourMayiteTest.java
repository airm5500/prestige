package util.interactions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Mise a jour Mayite (decisions du 08/12) sans base ni reseau. Bilan avant / apres : chaque DCI est lue une fois par
 * cycle, une page inchangee n'ecrit rien, la limite de pages arrete et la suivante reprend exactement apres, une
 * session perdue arrete sans perdre le point de reprise, une DCI proposee seulement si toutes les specialites du mot
 * ont la meme DCI. 300 jeux tires avec une graine fixe, plus des cas ecrits a la main.
 */
class MiseAJourMayiteTest {

    static final class Mayite implements MiseAJourMayite.Source {
        final Map<String, JSONArray> parDci = new HashMap<>(), parNom = new HashMap<>();
        final Map<String, String> textes = new HashMap<>();
        int pages, panneApres = -1;

        @Override
        public JSONObject rechercher(String nom, String dci) throws Exception {
            page();
            JSONArray a = nom.isEmpty() ? parDci.get(InteractionsLocales.cle(dci)) : parNom.get(nom);
            return new JSONObject().put("success", true).put("resultats", a == null ? new JSONArray() : a);
        }

        @Override
        public JSONObject monographie(String id) throws Exception {
            page();
            return new JSONObject().put("id", id).put("rubriques",
                    new JSONArray()
                            .put(new JSONObject().put("titre", "Posologie").put("texte", "Contre-indiqué avec AINS"))
                            .put(new JSONObject().put("titre", "Contre indications et Interactions").put("texte",
                                    textes.getOrDefault(id, ""))));
        }

        private void page() throws Exception {
            if (panneApres >= 0 && pages >= panneApres) {
                throw new IllegalStateException("SESSION_EXPIREE");
            }
            pages++;
        }

        @Override
        public boolean arret(Exception e) {
            return "SESSION_EXPIREE".equals(e.getMessage());
        }
    }

    static final class Depot implements MiseAJourMayite.Depot {
        final Map<String, String[]> connus = new LinkedHashMap<>();
        final List<String[]> dcis = new ArrayList<>(), sansDci = new ArrayList<>();
        final Map<String, String> empreintes = new HashMap<>();
        final Map<String, List<TexteInteractions.Trouve>> ecrits = new TreeMap<>();
        final Map<String, String> propositions = new TreeMap<>();
        final List<String> lus = new ArrayList<>();
        String reprise = "";
        int ecritures;

        @Override
        public Map<String, String[]> connus() {
            return connus;
        }

        @Override
        public List<String[]> dciUtilisees() {
            return dcis;
        }

        @Override
        public List<String[]> articlesSansDci() {
            List<String[]> r = new ArrayList<>();
            for (String[] a : sansDci) {
                if (!propositions.containsKey(a[0])) {
                    r.add(a);
                }
            }
            return r;
        }

        @Override
        public String empreinte(String cleDci) {
            return empreintes.get(cleDci);
        }

        @Override
        public int couples(String cleDci) {
            return ecrits.getOrDefault(cleDci, List.of()).size();
        }

        @Override
        public int[] enregistrer(String cleDci, String libelleDci, String ref, String empreinte,
                List<TexteInteractions.Trouve> trouves) {
            ecritures++;
            lus.add(cleDci);
            empreintes.put(cleDci, empreinte);
            int avant = ecrits.getOrDefault(cleDci, List.of()).size();
            ecrits.put(cleDci, trouves);
            return new int[] { Math.max(0, trouves.size() - avant), Math.min(avant, trouves.size()), 0 };
        }

        @Override
        public void proposer(String familleId, String nomDci, String ref, String nomSource) {
            propositions.put(familleId, nomDci);
        }

        @Override
        public String reprise() {
            return reprise;
        }

        @Override
        public void reprise(String point) {
            reprise = point;
        }
    }

    static JSONObject res(String id, String nom, String dci) {
        return new JSONObject().put("id", id).put("nom", nom).put("dci", dci);
    }

    static int[] pauses = new int[1];

    static MiseAJourMayite.Bilan lancer(Mayite m, Depot d, int pages) {
        return MiseAJourMayite.executer(m, d, pages, () -> pauses[0]++);
    }

    /** Contre-verification du 10/12 : une cle qui change de type (classe / substance homonymes) fait relire la page. */
    @Test
    void unChangementDeTypeFaitRelireLaPage() {
        Mayite m = new Mayite();
        Depot d = new Depot();
        d.connus.put("ains", new String[] { "CLASSE", "AINS" });
        d.dcis.add(new String[] { "ibuprofene", "IBUPROFENE" });
        m.parDci.put("ibuprofene", new JSONArray().put(res("X2", "BRUFEN", "Ibuprofène")));
        m.textes.put("X2", "AINS : prudence.");
        lancer(m, d, 100);
        assertEquals("CLASSE", d.ecrits.get("ibuprofene").get(0).type);
        int e = d.ecritures;
        lancer(m, d, 100);
        assertEquals(e, d.ecritures, "rien de change : page non reecrite");
        d.connus.put("ains", new String[] { "DCI", "AINS" });
        lancer(m, d, 100);
        assertEquals(e + 1, d.ecritures, "meme cle, autre type : page relue et reecrite");
        assertEquals("DCI", d.ecrits.get("ibuprofene").get(0).type);
    }

    @Test
    void casEcritsALaMain() {
        Mayite m = new Mayite();
        Depot d = new Depot();
        d.connus.put("ains", new String[] { "CLASSE", "AINS" });
        d.connus.put("warfarine", new String[] { "DCI", "Warfarine" });
        d.dcis.add(new String[] { "ibuprofene", "IBUPROFENE" });
        d.dcis.add(new String[] { "paracetamol", "Paracétamol" });
        d.dcis.add(new String[] { "inconnue", "Inconnue" });
        // ibuprofene : une specialite d'une autre DCI d'abord, puis la bonne
        m.parDci.put("ibuprofene", new JSONArray().put(res("X1", "IBU CODEINE", "Ibuprofène + Codéine"))
                .put(res("X2", "BRUFEN", "Ibuprofène")));
        m.textes.put("X2", "Association déconseillée avec la warfarine. AINS : prudence.");
        m.parDci.put("paracetamol", new JSONArray().put(res("X3", "DOLIPRANE", "Paracétamol")));
        // articles sans DCI : DOLIPRANE (une seule DCI) et VITAMINE (deux DCI : rien)
        d.sansDci.add(new String[] { "F1", "DOLIPRANE 500MG CPR" });
        d.sansDci.add(new String[] { "F2", "Doliprane 1000 mg" });
        d.sansDci.add(new String[] { "F3", "VITAMINE C" });
        d.sansDci.add(new String[] { "F4", "3M BANDE" });
        m.parNom.put("doliprane", new JSONArray().put(res("X3", "DOLIPRANE 500", "Paracétamol"))
                .put(res("X4", "DOLIPRANE 1000", "Paracétamol")).put(res("X5", "EFFERALGAN", "Codéine")));
        m.parNom.put("vitamine", new JSONArray().put(res("X6", "VITAMINE C", "Acide ascorbique"))
                .put(res("X7", "VITAMINE D", "Colécalciférol")));

        pauses[0] = 0;
        MiseAJourMayite.Bilan b = lancer(m, d, 100);
        assertEquals("TERMINEE", b.etat);
        // 3 recherches DCI + 2 monographies (inconnue : aucune) + 2 recherches par mot (doliprane, vitamine)
        assertEquals(7, b.pages);
        assertEquals(7, m.pages);
        assertEquals(7, pauses[0]);
        assertEquals(2, b.lues);
        assertEquals(List.of("ibuprofene", "paracetamol"), d.lus);
        List<TexteInteractions.Trouve> t = d.ecrits.get("ibuprofene");
        assertEquals(2, t.size());
        assertEquals("warfarine", t.get(0).cle);
        assertEquals(3, t.get(0).gravite);
        assertEquals("ains", t.get(1).cle);
        assertEquals(2, t.get(1).gravite); // la rubrique Posologie (« contre-indique ») n'est pas lue
        assertEquals(Map.of("F1", "Paracétamol", "F2", "Paracétamol"), d.propositions);
        assertEquals(2, b.propositions);
        assertEquals("", d.reprise);

        // deuxieme passage, rien de change : aucune ecriture, aucune nouvelle proposition
        int e = d.ecritures;
        MiseAJourMayite.Bilan b2 = lancer(m, d, 100);
        assertEquals(e, d.ecritures);
        assertEquals(0, b2.crees + b2.modifiees + b2.propositions);
        assertEquals(2, b2.inchangees); // les deux couples de la page d'ibuprofene
        assertEquals(6, b2.pages); // vitamine relue (pas de proposition), doliprane non (proposes)

        // le texte change : la page est reecrite
        m.textes.put("X2", "Contre-indiqué avec la warfarine.");
        MiseAJourMayite.Bilan b3 = lancer(m, d, 100);
        assertEquals(1, d.ecrits.get("ibuprofene").size());
        assertEquals(4, d.ecrits.get("ibuprofene").get(0).gravite);
        assertEquals(1, b3.modifiees);

        // un nouveau membre connu change l'empreinte : la page est relue avec lui
        d.connus.put("codeine", new String[] { "DCI", "Codéine" });
        m.textes.put("X2", "Contre-indiqué avec la warfarine ; codéine : à prendre en compte.");
        lancer(m, d, 100);
        assertEquals(2, d.ecrits.get("ibuprofene").size());
    }

    @Test
    void limiteDePagesEtSessionPerdueReprennentExactementApres() {
        Random h = new Random(20261208L);
        int partielles = 0, erreurs = 0;
        for (int n = 0; n < 300; n++) {
            Mayite m = new Mayite();
            Depot d = new Depot();
            d.connus.put("ains", new String[] { "CLASSE", "AINS" });
            int nd = h.nextInt(30);
            for (int i = 0; i < nd; i++) {
                String c = "dci" + (char) ('a' + h.nextInt(26)) + i;
                d.dcis.add(new String[] { c, c.toUpperCase() });
                if (h.nextInt(4) > 0) {
                    m.parDci.put(c, new JSONArray().put(res("M" + i, "SPE " + i, c)));
                    m.textes.put("M" + i, h.nextBoolean() ? "Prudence avec les AINS." : "Rien.");
                }
            }
            int na = h.nextInt(20);
            for (int i = 0; i < na; i++) {
                String mot = "prod" + (char) ('a' + h.nextInt(8));
                d.sansDci.add(new String[] { "F" + i, mot.toUpperCase() + " " + i });
                m.parNom.putIfAbsent(mot, new JSONArray().put(res("N" + mot, mot.toUpperCase() + " 1", "Dci " + mot)));
            }
            // reference : un seul passage sans limite
            Mayite mr = new Mayite();
            mr.parDci.putAll(m.parDci);
            mr.parNom.putAll(m.parNom);
            mr.textes.putAll(m.textes);
            Depot dr = new Depot();
            dr.connus.putAll(d.connus);
            dr.dcis.addAll(d.dcis);
            dr.sansDci.addAll(d.sansDci);
            assertEquals("TERMINEE", lancer(mr, dr, 100000).etat);

            // en plusieurs passages : petite limite, pannes de session
            int tours = 0;
            MiseAJourMayite.Bilan b;
            do {
                m.pages = 0;
                m.panneApres = h.nextInt(4) == 0 ? h.nextInt(5) : -1;
                b = lancer(m, d, 2 + h.nextInt(6));
                assertTrue(b.pages <= 7 && m.pages <= 7);
                partielles += "PARTIELLE".equals(b.etat) ? 1 : 0;
                erreurs += "ERREUR".equals(b.etat) ? 1 : 0;
                assertTrue(++tours < 500, "jamais fini");
            } while (!"TERMINEE".equals(b.etat));
            assertEquals(dr.lus, d.lus, "jeu " + n + " : DCI lues une fois, dans l'ordre");
            assertEquals(dr.propositions, d.propositions, "jeu " + n + " : propositions");
            assertEquals(dr.ecrits.keySet(), d.ecrits.keySet());
            assertEquals("", d.reprise);
        }
        assertTrue(partielles > 300 && erreurs > 50, partielles + " partielles, " + erreurs + " erreurs");
    }

    @Test
    void premierMot() {
        assertEquals("doliprane", MiseAJourMayite.premierMot("DOLIPRANE 500MG"));
        assertEquals("efferalgan", MiseAJourMayite.premierMot("Efferalgan® 1g"));
        assertEquals(null, MiseAJourMayite.premierMot("3M BANDE"));
        assertEquals(null, MiseAJourMayite.premierMot("ABC 12"));
        assertEquals(null, MiseAJourMayite.premierMot(""));
        assertEquals("eau", "eau"); // 3 lettres : refuse ci-dessous
        assertEquals(null, MiseAJourMayite.premierMot("EAU OXYGENEE"));
    }
}
