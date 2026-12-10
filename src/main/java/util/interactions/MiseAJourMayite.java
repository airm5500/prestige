package util.interactions;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Mise a jour des interactions depuis Mayite, en tache de fond (decisions du 08/12/2026) : jamais pendant une vente,
 * jamais lue par la vente. Logique sans base ni reseau (MiseAJourMayiteTest) ; la base et Mayite sont derriere
 * {@link Depot} et {@link Source}.
 *
 * Travail, dans cet ordre, repris la ou la mise a jour precedente s'est arretee :
 * <ol>
 * <li>« 1|cle » : chaque DCI utilisee par un article actif. Recherche Mayite par DCI, puis monographie de la premiere
 * specialite de meme DCI (aucune : rien) ; la rubrique des interactions donne les couples ({@link TexteInteractions}),
 * a relire. Empreinte (texte + catalogue des cles connues) inchangee : rien n'est reecrit.</li>
 * <li>« 2|mot » : les articles actifs sans DCI, groupes par premier mot du nom (4 lettres au moins). Une recherche
 * Mayite par ce mot ; si toutes les specialites dont le nom commence par ce mot ont la meme DCI, elle est proposee pour
 * ces articles (onglet « Gestion DCI », jamais appliquee d'office).</li>
 * </ol>
 * Chaque page lue compte ; au-dela de {@code pagesMax}, la mise a jour s'arrete et garde son point de reprise. Session
 * Mayite perdue : arret, point de reprise garde. Aucun texte n'est journalise.
 */
public final class MiseAJourMayite {

    /** Mayite : recherche et monographie. */
    public interface Source {
        JSONObject rechercher(String nom, String dci) throws Exception;

        JSONObject monographie(String id) throws Exception;

        /** Vrai si l'erreur doit arreter la mise a jour (session perdue, connexion refusee). */
        boolean arret(Exception e);
    }

    /** Base. */
    public interface Depot {
        /** cle -> {type, libelle} : substances (DCI) et classes connues. */
        Map<String, String[]> connus();

        /** {cle, libelle} des DCI des articles actifs. */
        List<String[]> dciUtilisees();

        /** {famille, nom} des articles actifs sans DCI et sans proposition. */
        List<String[]> articlesSansDci();

        /** Empreinte gardee pour la page Mayite de cette DCI (null si aucune). */
        String empreinte(String cleDci);

        /** Nombre de couples MAYITE actifs tires de la page de cette DCI. */
        int couples(String cleDci);

        /** Couples MAYITE de cette DCI : cree, modifie, inchange ; les couples disparus de la page sont desactives. */
        int[] enregistrer(String cleDci, String libelleDci, String ref, String empreinte,
                List<TexteInteractions.Trouve> trouves);

        void proposer(String familleId, String nomDci, String ref, String nomSource);

        String reprise();

        void reprise(String point);
    }

    /** Pause entre deux pages. */
    public interface Pause {
        void attendre() throws InterruptedException;
    }

    /** Bilan d'une mise a jour (une ligne de t_interaction_maj). */
    public static final class Bilan {
        /** Pages lues ; monographies lues ; couples crees, modifies, inchanges ; articles proposes ; erreurs. */
        public int pages, lues, crees, modifiees, inchangees, propositions, erreurs;
        public String etat = "TERMINEE", message = "";
    }

    private MiseAJourMayite() {
    }

    public static Bilan executer(Source s, Depot d, int pagesMax, Pause pause) {
        Bilan b = new Bilan();
        Map<String, String[]> connus = d.connus();
        // cles et types : une cle qui change de type (classe / substance homonymes) fait relire les pages (10/12)
        StringBuilder cat = new StringBuilder();
        for (Map.Entry<String, String[]> e : new TreeMap<>(connus).entrySet()) {
            cat.append(e.getKey()).append('=').append(e.getValue()[0]).append(',');
        }
        String catalogue = empreinte(cat.toString());
        TreeMap<String, Object> travail = new TreeMap<>();
        for (String[] x : d.dciUtilisees()) {
            travail.put("1|" + x[0], x);
        }
        Map<String, List<String[]>> groupes = new LinkedHashMap<>();
        for (String[] a : d.articlesSansDci()) {
            String mot = premierMot(a[1]);
            if (mot != null) {
                groupes.computeIfAbsent(mot, k -> new ArrayList<>()).add(a);
            }
        }
        for (Map.Entry<String, List<String[]>> g : groupes.entrySet()) {
            travail.put("2|" + g.getKey(), g.getValue());
        }
        String reprise = d.reprise() == null ? "" : d.reprise();
        String fait = reprise;
        for (Map.Entry<String, Object> e : travail.tailMap(reprise, false).entrySet()) {
            int besoin = e.getKey().startsWith("1|") ? 2 : 1;
            if (b.pages + besoin > pagesMax) {
                b.etat = "PARTIELLE";
                b.message = "Limite de " + pagesMax + " pages atteinte : la suite à la prochaine mise à jour.";
                d.reprise(fait);
                return b;
            }
            try {
                if (e.getKey().startsWith("1|")) {
                    dci(s, d, (String[]) e.getValue(), connus, catalogue, b, pause);
                } else {
                    @SuppressWarnings("unchecked")
                    List<String[]> articles = (List<String[]>) e.getValue();
                    proposer(s, d, e.getKey().substring(2), articles, b, pause);
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                b.etat = "INTERROMPUE";
                b.message = "Mise à jour interrompue.";
                d.reprise(fait);
                return b;
            } catch (Exception ex) {
                if (s.arret(ex)) {
                    b.etat = "ERREUR";
                    b.message = "Mayité ne répond plus (session Ubipharm) : la suite à la prochaine mise à jour.";
                    d.reprise(fait);
                    return b;
                }
                b.erreurs++;
            }
            fait = e.getKey();
        }
        d.reprise("");
        return b;
    }

    private static void dci(Source s, Depot d, String[] dci, Map<String, String[]> connus, String catalogue, Bilan b,
            Pause pause) throws Exception {
        pause.attendre();
        b.pages++;
        JSONArray res = s.rechercher("", dci[1]).optJSONArray("resultats");
        String id = null;
        for (int i = 0; res != null && i < res.length() && id == null; i++) {
            JSONObject r = res.getJSONObject(i);
            if (InteractionsLocales.cle(r.optString("dci")).equals(dci[0])) {
                id = r.optString("id", null);
            }
        }
        if (id == null) {
            return;
        }
        pause.attendre();
        b.pages++;
        JSONObject m = s.monographie(id);
        b.lues++;
        StringBuilder texte = new StringBuilder();
        JSONArray rub = m.optJSONArray("rubriques");
        for (int i = 0; rub != null && i < rub.length(); i++) {
            JSONObject r = rub.getJSONObject(i);
            if (TexteInteractions.rubriqueInteractions(r.optString("titre"))) {
                texte.append(r.optString("texte")).append('\n');
            }
        }
        String emp = empreinte(id + "|" + texte + "|" + catalogue);
        if (emp.equals(d.empreinte(dci[0]))) {
            b.inchangees += d.couples(dci[0]);
            return;
        }
        Set<String> propres = new LinkedHashSet<>();
        for (String[] x : InteractionsLocales.substances(dci[1])) {
            propres.add(x[0]);
        }
        List<TexteInteractions.Trouve> t = TexteInteractions.lire(texte.toString(), propres, connus);
        int[] r = d.enregistrer(dci[0], dci[1], id, emp, t);
        b.crees += r[0];
        b.modifiees += r[1];
        b.inchangees += r[2];
    }

    private static void proposer(Source s, Depot d, String mot, List<String[]> articles, Bilan b, Pause pause)
            throws Exception {
        pause.attendre();
        b.pages++;
        JSONArray res = s.rechercher(mot, "").optJSONArray("resultats");
        Set<String> dcis = new LinkedHashSet<>();
        String nomDci = null, ref = null, nomSource = null;
        for (int i = 0; res != null && i < res.length(); i++) {
            JSONObject r = res.getJSONObject(i);
            if (!mot.equals(premierMot(r.optString("nom")))) {
                continue;
            }
            String c = InteractionsLocales.cle(r.optString("dci"));
            dcis.add(c);
            if (nomDci == null) {
                nomDci = r.optString("dci").trim();
                ref = r.optString("id", null);
                nomSource = r.optString("nom");
            }
        }
        if (dcis.size() != 1 || dcis.contains("")) {
            return;
        }
        for (String[] a : articles) {
            d.proposer(a[0], nomDci, ref, nomSource);
            b.propositions++;
        }
    }

    /** Premier mot du nom (cle), 4 lettres au moins, sans chiffre ; sinon null. */
    public static String premierMot(String nom) {
        String c = InteractionsLocales.cle(nom);
        String m = c.isEmpty() ? "" : c.split(" ")[0];
        return m.length() >= 4 && m.matches("[a-z]+") ? m : null;
    }

    public static String empreinte(String s) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte x : h) {
                sb.append(String.format("%02x", x));
            }
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
