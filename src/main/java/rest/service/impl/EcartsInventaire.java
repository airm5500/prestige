package rest.service.impl;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import rest.report.pdf.TableauPdf;

/**
 * Plan du 21/11, point 12 : liste des ecarts d'un inventaire, servie par l'API REST, avec le stock reserve lu au moment
 * de l'impression (reponse du 22/11). Memes lignes et memes totaux que l'ancienne edition (ws_generate_pdf.jsp, modeles
 * rp_fiche_inventaire_ecart_*) : produits inventories dont le compte differe du stock machine, regroupes par
 * emplacement, famille ou grossiste selon le type de l'inventaire ; « manquant » (ecart negatif) et « surplus » (ecart
 * positif), regroupes de meme (plan du 27/12). Une page commence par groupe, quantites et lignes en manque en gras.
 * Totaux par groupe et total general : valeur comptee et valeur de l'ecart, au prix de vente et au prix d'achat.
 *
 * <p>
 * Classe sans base : les lignes arrivent lues, les sections sortent formees ; regles verifiees par
 * EcartsInventaireCoherenceTest.
 */
public final class EcartsInventaire {

    private EcartsInventaire() {
    }

    /** Une ligne inventoriee, telle que lue en base. */
    public static final class Ligne {
        public String groupe, cip, designation;
        public long prixVente, prixAchat;
        public int machine, compte, reserve;
        /** cahier des charges du 13/12 : ecart de la reserve comptee (null : reserve non comptee) */
        public Integer ecartReserve;

        public Ligne(String groupe, String cip, String designation, long prixVente, long prixAchat, int machine,
                int compte, int reserve) {
            this.groupe = groupe == null || groupe.trim().isEmpty() ? "Sans regroupement" : groupe.trim();
            this.cip = cip == null ? "" : cip;
            this.designation = designation == null ? "" : designation;
            this.prixVente = prixVente;
            this.prixAchat = prixAchat;
            this.machine = machine;
            this.compte = compte;
            this.reserve = reserve;
        }

        public int ecart() {
            return compte - machine;
        }

        public int ecartReserve() {
            return ecartReserve == null ? 0 : ecartReserve;
        }

        public Ligne avecEcartReserve(Integer ecart) {
            this.ecartReserve = ecart;
            return this;
        }
    }

    /** Totaux d'un groupe ou de toute l'edition. */
    public static final class Totaux {
        public int produits, ecart, reserve, ecartReserve;
        public long compteVente, compteAchat, ecartVente, ecartAchat, ecartReserveAchat;

        void ajouter(Ligne l) {
            produits++;
            ecart += l.ecart();
            reserve += l.reserve;
            compteVente += l.prixVente * l.compte;
            compteAchat += l.prixAchat * l.compte;
            ecartVente += l.prixVente * l.ecart();
            ecartAchat += l.prixAchat * l.ecart();
            ecartReserve += l.ecartReserve();
            ecartReserveAchat += l.prixAchat * l.ecartReserve();
        }
    }

    /** Filtre de l'ancienne edition : « manquant », « surplus », ou tous les ecarts. */
    public static boolean retenue(Ligne l, String filtre) {
        /* cahier des charges du 13/12 : un ecart de reserve compte comme un ecart de la ligne */
        if ("manquant".equalsIgnoreCase(filtre)) {
            return l.ecart() < 0 || l.ecartReserve() < 0;
        }
        if ("surplus".equalsIgnoreCase(filtre)) {
            return l.ecart() > 0 || l.ecartReserve() > 0;
        }
        return l.ecart() != 0 || l.ecartReserve() != 0;
    }

    /** Lignes retenues, regroupees dans l'ordre d'arrivee (la requete trie par groupe puis designation). */
    public static Map<String, List<Ligne>> groupes(List<Ligne> lignes, String filtre) {
        Map<String, List<Ligne>> g = new LinkedHashMap<>();
        for (Ligne l : lignes) {
            if (retenue(l, filtre)) {
                g.computeIfAbsent(l.groupe, k -> new ArrayList<>()).add(l);
            }
        }
        return g;
    }

    public static Totaux totaux(List<Ligne> lignes) {
        Totaux t = new Totaux();
        for (Ligne l : lignes) {
            t.ajouter(l);
        }
        return t;
    }

    public static String[] entetes(boolean stock, boolean reserve) {
        return entetes(stock, reserve, false);
    }

    public static String[] entetes(boolean stock, boolean reserve, boolean ecartReserve) {
        List<String> e = new ArrayList<>(List.of("CIP", "Stock compté", "Désignation", "Prix vente", "Prix achat"));
        if (stock) {
            e.add("Stock machine");
        }
        e.add("Écart");
        if (reserve) {
            e.add("Stock réserve");
        }
        e.add("Écart × prix vente");
        e.add("Écart × prix achat");
        if (ecartReserve) {
            e.add("Écart réserve");
            e.add("Écart réserve × prix achat");
        }
        return e.toArray(new String[0]);
    }

    private static String[] valeurs(String cip, String designation, String pv, String pa, String machine, String compte,
            String ecart, String reserve, String ev, String ea, boolean stock, boolean avecReserve,
            String[] ecartReserve) {
        List<String> v = new ArrayList<>(List.of(cip, compte, designation, pv, pa));
        if (stock) {
            v.add(machine);
        }
        v.add(ecart);
        if (avecReserve) {
            v.add(reserve);
        }
        v.add(ev);
        v.add(ea);
        if (ecartReserve != null) {
            v.add(ecartReserve[0]);
            v.add(ecartReserve[1]);
        }
        return v.toArray(new String[0]);
    }

    private static float[] largeurs(boolean stock, boolean reserve, boolean ecartReserve) {
        List<Float> l = new ArrayList<>(List.of(9.5f, 7.5f, 27f, 7.5f, 7.5f));
        if (stock) {
            l.add(8f);
        }
        l.add(6.5f);
        if (reserve) {
            l.add(7f);
        }
        l.add(9f);
        l.add(9f);
        if (ecartReserve) {
            l.add(7f);
            l.add(9f);
        }
        float[] r = new float[l.size()];
        for (int i = 0; i < r.length; i++) {
            r[i] = l.get(i);
        }
        return r;
    }

    private static boolean[] droite(int n) {
        boolean[] d = new boolean[n];
        for (int i = 1; i < n; i++) {
            d[i] = i != 2;
        }
        return d;
    }

    private static boolean[] gras(String[] entetes) {
        boolean[] g = new boolean[entetes.length];
        for (int i = 0; i < g.length; i++) {
            g[i] = entetes[i].startsWith("Stock") || "Écart".equals(entetes[i]) || "Écart réserve".equals(entetes[i]);
        }
        return g;
    }

    /** Écart de quantité, avec son signe : « +3 », « -2 », « 0 ». */
    public static String signe(int ecart) {
        return ecart > 0 ? "+" + ecart : String.valueOf(ecart);
    }

    /** Nombre au format de l'officine : espace pour les milliers, signe moins devant. */
    public static String nombre(long v) {
        String s = String.valueOf(Math.abs(v));
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            if (i > 0 && (s.length() - i) % 3 == 0) {
                b.append(' ');
            }
            b.append(s.charAt(i));
        }
        return (v < 0 ? "-" : "") + b;
    }

    /**
     * Sections de l'edition : un tableau par groupe (ses lignes, puis sa ligne « Total »), puis le total general.
     */
    public static List<TableauPdf.Section> sections(List<Ligne> lignes, String filtre, boolean stock, boolean reserve) {
        List<TableauPdf.Section> sections = new ArrayList<>();
        /* cahier des charges du 13/12 : colonnes de l'ecart de reserve seulement si une ligne en a un */
        boolean avecEcartReserve = false;
        for (Ligne l : lignes) {
            avecEcartReserve |= l.ecartReserve != null && l.ecartReserve != 0;
        }
        String[] entetes = entetes(stock, reserve, avecEcartReserve);
        float[] largeurs = largeurs(stock, reserve, avecEcartReserve);
        Totaux general = new Totaux();
        for (Map.Entry<String, List<Ligne>> g : groupes(lignes, filtre).entrySet()) {
            TableauPdf.Section s = new TableauPdf.Section();
            s.titre = g.getKey();
            s.entetes = entetes;
            s.largeurs = largeurs;
            s.droite = droite(entetes.length);
            s.lignes = new ArrayList<>();
            s.colonnesGras = gras(entetes);
            s.lignesGras = new java.util.HashSet<>();
            for (Ligne l : g.getValue()) {
                general.ajouter(l);
                if (l.ecart() < 0 || l.ecartReserve() < 0) {
                    s.lignesGras.add(s.lignes.size());
                }
                s.lignes.add(
                        valeurs(l.cip, l.designation, nombre(l.prixVente), nombre(l.prixAchat),
                                String.valueOf(l.machine), String.valueOf(l.compte), signe(l.ecart()),
                                String.valueOf(l.reserve), nombre(l.prixVente * l.ecart()),
                                nombre(l.prixAchat * l.ecart()), stock, reserve,
                                avecEcartReserve
                                        ? new String[] { l.ecartReserve == null ? "" : signe(l.ecartReserve),
                                                l.ecartReserve == null ? "" : nombre(l.prixAchat * l.ecartReserve) }
                                        : null));
            }
            Totaux t = totaux(g.getValue());
            s.lignesGras.add(s.lignes.size());
            /* plan du 27/12 : les quantites d'ecart ne s'additionnent pas (produits differents), les montants oui */
            s.lignes.add(valeurs("",
                    "Total " + g.getKey() + " (" + t.produits + " produit" + (t.produits > 1 ? "s" : "") + ")", "", "",
                    "", "", "", String.valueOf(t.reserve), nombre(t.ecartVente), nombre(t.ecartAchat), stock, reserve,
                    avecEcartReserve ? new String[] { "", nombre(t.ecartReserveAchat) } : null));
            sections.add(s);
        }
        TableauPdf.Section total = new TableauPdf.Section();
        total.titre = "Total général";
        List<String> te = new ArrayList<>(List.of("Produits", "Valeur comptée (prix vente)",
                "Valeur comptée (prix achat)", "Écart × prix vente", "Écart × prix achat"));
        List<String> tv = new ArrayList<>(List.of(String.valueOf(general.produits), nombre(general.compteVente),
                nombre(general.compteAchat), nombre(general.ecartVente), nombre(general.ecartAchat)));
        if (avecEcartReserve) {
            te.add("Écart réserve × prix achat");
            tv.add(nombre(general.ecartReserveAchat));
        }
        total.entetes = te.toArray(new String[0]);
        total.droite = new boolean[te.size()];
        java.util.Arrays.fill(total.droite, true);
        total.lignes = new ArrayList<>();
        total.lignes.add(tv.toArray(new String[0]));
        total.lignesGras = java.util.Set.of(0);
        total.aLaSuite = true;
        sections.add(total);
        return sections;
    }

    /** Sous-titre : inventaire, filtre, options. */
    public static String sousTitre(String inventaire, String filtre, boolean stock, boolean reserve, String le) {
        String f = "manquant".equalsIgnoreCase(filtre) ? "Manquants (écart négatif)"
                : "surplus".equalsIgnoreCase(filtre) ? "Surplus (écart positif)" : "Tous les écarts";
        return (inventaire == null ? "" : inventaire) + " · " + f + (stock ? " · avec le stock machine" : "")
                + (reserve ? " · stock réserve au " + le : "");
    }

    /**
     * Retour du 12/12 (point 1e) : partie du nom du fichier de la liste des ecarts qui dit son perimetre : « Total »
     * quand tous les emplacements sont imprimes, sinon le libelle de l'emplacement choisi (nettoye comme le nom de
     * l'inventaire : sans accents, separateurs remplaces par « _ », 40 caracteres au plus).
     */
    public static String perimetreFichier(String libelleEmplacement) {
        String e = nettoyerNomFichier(libelleEmplacement);
        if (e.isEmpty()) {
            return "Total";
        }
        return e.length() > 40 ? e.substring(0, 40).replaceAll("_+$", "") : e;
    }

    /** Texte reduit aux lettres et chiffres non accentues, separes par « _ », sans « _ » en tete ni en fin. */
    public static String nettoyerNomFichier(String texte) {
        if (texte == null) {
            return "";
        }
        return java.text.Normalizer.normalize(texte, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .replaceAll("[^A-Za-z0-9]+", "_").replaceAll("^_+|_+$", "");
    }

    /**
     * Lignes que la liste des ecarts imprimerait (meme regle que {@link #retenue}) : sert a prevenir, sans generer de
     * PDF, qu'il n'y a aucun ecart (point 1e). {@code ecarts} : les ecarts (compte - stock machine) des lignes.
     */
    public static int nombreRetenues(java.util.Collection<Integer> ecarts, String filtre) {
        int n = 0;
        for (Integer e : ecarts) {
            int v = e == null ? 0 : e;
            if ("manquant".equalsIgnoreCase(filtre) ? v < 0 : "surplus".equalsIgnoreCase(filtre) ? v > 0 : v != 0) {
                n++;
            }
        }
        return n;
    }
}
