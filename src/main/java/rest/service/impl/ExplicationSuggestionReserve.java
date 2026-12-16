package rest.service.impl;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

import dal.TMouvementReserve;
import dal.TSuggestionReserve;

/**
 * Plan du 15/12, points 8 et 9 : explications en clair d'une ligne de suggestion de reserve, sans acces a la base.
 * <ul>
 * <li>point 8 : texte du declencheur (« a la creation », puis « maintenant ») et motif « Rien a envoyer » ;</li>
 * <li>point 9 : tableau chronologique de ce qui est arrive au produit et sa conclusion.</li>
 * </ul>
 * Les quantites et le calcul de la proposition ne changent pas : ce sont ceux figes a la creation de la ligne.
 */
final class ExplicationSuggestionReserve {

    /** Code d'une ligne qui n'avait plus rien a deplacer au traitement (reserve vide) : affichee « Sans objet ». */
    static final String CODE_RIEN_A_ENVOYER = "RIEN_A_ENVOYER";

    private ExplicationSuggestionReserve() {
    }

    private static String date(Date d) {
        return d == null ? "" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format(d);
    }

    private static String boites(int n) {
        return n + (Math.abs(n) > 1 ? " boîtes" : " boîte");
    }

    // ------------------------------------------------------------------ point 8 : declencheur

    /**
     * Texte court (cellule) et phrase entiere (infobulle) du declencheur d'une ligne.
     *
     * @param rayonActuel
     *            stock rayon actuel, ou {@code null} s'il n'est pas connu (la partie « Maintenant » est alors omise)
     *
     * @return {court, detail}
     */
    static String[] declencheur(String categorie, int rayon, int reserve, int objectif, int propose, Date creation,
            Integer rayonActuel, Integer reserveActuel) {
        StringBuilder d = new StringBuilder("À la création");
        if (creation != null) {
            d.append(" (").append(date(creation)).append(')');
        }
        d.append(" : rayon ").append(rayon).append(", réserve ").append(reserve).append(", objectif rayon ")
                .append(objectif).append(". ");
        String court;
        if (TSuggestionReserve.CATEGORIE_RESERVE.equals(categorie)) {
            int surplus = Math.max(0, rayon - objectif);
            d.append("Le rayon dépasse l'objectif de ").append(surplus);
            if (propose == surplus) {
                d.append(" : on propose de ranger ").append(propose).append(" en réserve.");
            } else {
                d.append(" ; quantité retenue à la création : ").append(propose).append(" (saisie, pas le calcul).");
            }
            court = "Rayon " + rayon + ", objectif " + objectif + " : ranger " + propose;
        } else {
            int manque = Math.max(0, objectif - rayon);
            if (rayon < 0) {
                d.append("Le rayon est négatif : ").append(boites(-rayon))
                        .append(" sont sorties du rayon de plus qu'il n'en contenait (ventes ou corrections). ");
            }
            d.append("Pour atteindre l'objectif, il manque ").append(manque).append(" ; la réserve en contient ")
                    .append(reserve);
            if (propose == Math.min(reserve, manque)) {
                d.append(" : on propose ").append(propose).append(" (le plus petit des deux).");
            } else {
                d.append(" ; quantité retenue à la création : ").append(propose).append(" (saisie, pas le calcul).");
            }
            court = "Rayon " + rayon + ", objectif " + objectif + " : envoyer " + propose;
        }
        if (rayonActuel != null && reserveActuel != null) {
            d.append(" Maintenant : rayon ").append(rayonActuel).append(", réserve ").append(reserveActuel).append('.');
        }
        return new String[] { court, d.toString() };
    }

    // ------------------------------------------------------------------ mouvements de reserve

    /** Un mouvement de reserve lu en base (t_mouvement_reserve). */
    static final class MouvementReserve {
        final String id;
        final Date date;
        final String type;
        final String origine;
        final int qte;
        final int rayonAvant;
        final int rayonApres;
        final int reserveAvant;
        final int reserveApres;
        final String motif;
        final String login;

        MouvementReserve(String id, Date date, String type, String origine, int qte, int rayonAvant, int rayonApres,
                int reserveAvant, int reserveApres, String motif, String login) {
            this.id = id;
            this.date = date;
            this.type = type == null ? "" : type;
            this.origine = origine == null ? "" : origine;
            this.qte = qte;
            this.rayonAvant = rayonAvant;
            this.rayonApres = rayonApres;
            this.reserveAvant = reserveAvant;
            this.reserveApres = reserveApres;
            this.motif = motif == null ? "" : motif.trim();
            this.login = login == null ? "" : login;
        }

        boolean inventaire() {
            return TMouvementReserve.TYPE_AJUSTEMENT.equals(type)
                    && ClotureInventaireSql.ORIGINE_INVENTAIRE.equals(origine);
        }

        /** « réappro rayon », « inventaire de réserve », « ajustement réserve »... */
        String libelle() {
            String l;
            if (TMouvementReserve.TYPE_REASSORT.equals(type)) {
                l = "réappro rayon";
            } else if (TMouvementReserve.TYPE_ASSORT.equals(type)) {
                l = "réappro réserve";
            } else if (inventaire()) {
                l = "inventaire de réserve";
            } else if (TMouvementReserve.TYPE_AJUSTEMENT.equals(type)) {
                l = "ajustement réserve";
            } else {
                l = type.toLowerCase();
            }
            return ReserveServiceImpl.ORIGINE_MAJ_RAPIDE.equals(origine) ? l + " (MAJ rapide)" : l;
        }
    }

    /**
     * Motif d'une ligne « Sans objet » : la reserve est a 0, depuis le dernier mouvement de reserve enregistre depuis
     * la creation de la suggestion (ou aucun).
     */
    static String motifRienAEnvoyer(MouvementReserve dernier) {
        if (dernier == null) {
            return "Rien à envoyer : la réserve est à 0 (aucun mouvement de réserve depuis la création de la suggestion).";
        }
        String debut = "Rien à envoyer : la réserve est à 0 depuis le " + date(dernier.date) + " (" + dernier.libelle();
        String fin = (dernier.login.isEmpty() ? "" : ", " + dernier.login) + ").";
        String motif = "";
        if (!dernier.motif.isEmpty() && !TMouvementReserve.TYPE_REASSORT.equals(dernier.type)
                && !TMouvementReserve.TYPE_ASSORT.equals(dernier.type)) {
            motif = ", " + dernier.motif;
        }
        // 255 caracteres (taille de la colonne) : seul le motif saisi est raccourci, la date et le login restent
        int place = 255 - debut.length() - fin.length();
        if (motif.length() > place) {
            motif = place > 1 ? motif.substring(0, place - 1) + "…" : "";
        }
        String s = debut + motif + fin;
        return s.length() > 255 ? s.substring(0, 254) + "…" : s;
    }

    // ------------------------------------------------------------------ point 9 : historique

    /** Un mouvement du rayon lu en base (HMvtProduit) : vente, ajustement, entree... */
    static final class MouvementRayon {
        final Date date;
        final String typeMvt;
        final String libelleType;
        final int qte;
        final int avant;
        final int apres;
        final String motif;
        final String login;

        MouvementRayon(Date date, String typeMvt, String libelleType, int qte, int avant, int apres, String motif,
                String login) {
            this.date = date;
            this.typeMvt = typeMvt == null ? "" : typeMvt;
            this.libelleType = libelleType == null ? "" : libelleType;
            this.qte = qte;
            this.avant = avant;
            this.apres = apres;
            this.motif = motif == null ? "" : motif.trim();
            this.login = login == null ? "" : login;
        }

        boolean vente() {
            return "02".equals(typeMvt) || "12".equals(typeMvt);
        }
    }

    /** Ce que la ligne de suggestion etait a la creation, et ce qu'en a fait le traitement. */
    static final class Ligne {
        String categorie;
        String reference;
        Date creation;
        String createur;
        int rayon;
        int reserve;
        int objectif;
        int propose;
        int retenue;
        String etat;
        String codeEchec;
        String motifLigne;
        int deplacee;
        String mouvementTraitement;
        Date dateTraitement;
        String traitant;
        Integer rayonActuel;
        Integer reserveActuel;
        /** Toutes les tentatives de traitement, de la plus ancienne a la plus recente (vide pour une ligne d'avant). */
        List<Tentative> tentatives = new ArrayList<>();
        /** Mouvements plus anciens non affiches (volume borne). */
        int masques;
    }

    /** Une tentative de traitement gardee en base (t_suggestion_reserve_tentative). */
    static final class Tentative {
        final Date date;
        final String login;
        final String etat;
        final String code;
        final String motif;
        final int qteDeplacee;
        final String mouvementId;

        Tentative(Date date, String login, String etat, String code, String motif, int qteDeplacee,
                String mouvementId) {
            this.date = date;
            this.login = login == null ? "" : login;
            this.etat = etat == null ? "" : etat;
            this.code = code;
            this.motif = motif == null ? "" : motif;
            this.qteDeplacee = qteDeplacee;
            this.mouvementId = mouvementId;
        }
    }

    private static final class Etape {
        final Date date;
        Date fin;
        final int ordre;
        String quoi;
        final Set<String> logins = new LinkedHashSet<>();
        Integer rayon;
        Integer reserve;
        String sorte;
        int qte;
        int nombre;
        MouvementReserve mvt;
        /** Stocks avant l'etape, quand ils sont connus : servent a ordonner les etapes de la meme seconde. */
        Integer rayonAvant;
        Integer reserveAvant;

        Etape(Date date, int ordre, String sorte) {
            this.date = date;
            this.ordre = ordre;
            this.sorte = sorte;
        }
    }

    /**
     * Tableau chronologique (depuis le debut donne : dernier mouvement de reserve avant la creation) et conclusion. Les
     * ventes consecutives sont regroupees en une ligne. Rayon et reserve sont ceux apres chaque etape.
     */
    static JSONObject historique(Ligne l, List<MouvementReserve> reserves, List<MouvementRayon> rayons) {
        List<Etape> etapes = new ArrayList<>();
        int ordre = 0;
        Set<String> mouvementsTraitement = new LinkedHashSet<>();
        if (l.mouvementTraitement != null) {
            mouvementsTraitement.add(l.mouvementTraitement);
        }
        for (Tentative t : l.tentatives) {
            if (t.mouvementId != null) {
                mouvementsTraitement.add(t.mouvementId);
            }
        }
        for (MouvementReserve m : reserves) {
            Etape e = new Etape(m.date, ordre++, "RESERVE");
            e.mvt = m;
            e.rayon = m.rayonApres;
            e.reserve = m.reserveApres;
            e.rayonAvant = m.rayonAvant;
            e.reserveAvant = m.reserveAvant;
            e.logins.add(m.login);
            if (m.id != null && mouvementsTraitement.contains(m.id)) {
                e.sorte = "TRAITEMENT";
                e.quoi = "Traitement de la suggestion : " + boites(m.qte)
                        + (TMouvementReserve.TYPE_ASSORT.equals(m.type) ? " du rayon vers la réserve"
                                : " de la réserve vers le rayon");
            } else if (TMouvementReserve.TYPE_REASSORT.equals(m.type)) {
                e.quoi = "Réappro rayon : " + boites(m.qte) + " de la réserve vers le rayon";
            } else if (TMouvementReserve.TYPE_ASSORT.equals(m.type)) {
                e.quoi = "Réappro réserve : " + boites(m.qte) + " du rayon vers la réserve";
            } else if (m.inventaire()) {
                e.quoi = "Inventaire de réserve : réserve " + m.reserveAvant + " → " + m.reserveApres;
            } else if (TMouvementReserve.TYPE_AJUSTEMENT.equals(m.type)) {
                int delta = m.reserveApres - m.reserveAvant;
                e.quoi = "Ajustement réserve : " + (delta > 0 ? "+" : "") + delta
                        + (m.motif.isEmpty() ? "" : " (" + m.motif + ")");
            } else {
                e.quoi = m.libelle() + " : " + boites(m.qte);
            }
            if (ReserveServiceImpl.ORIGINE_MAJ_RAPIDE.equals(m.origine)) {
                e.quoi += " (MAJ rapide)";
            }
            etapes.add(e);
        }
        for (MouvementRayon m : rayons) {
            Etape e = new Etape(m.date, ordre++, m.vente() ? "VENTE" : "RAYON");
            e.rayon = m.apres;
            e.rayonAvant = m.avant;
            e.logins.add(m.login);
            e.qte = m.vente() ? m.qte : m.apres - m.avant;
            e.nombre = 1;
            if (!m.vente()) {
                String lib = "07".equals(m.typeMvt) || "08".equals(m.typeMvt) ? "Ajustement rayon"
                        : premiereMajuscule(m.libelleType);
                e.quoi = lib + " : " + (e.qte > 0 ? "+" : "") + e.qte + (m.motif.isEmpty() ? "" : " (" + m.motif + ")");
            }
            etapes.add(e);
        }
        Etape creation = new Etape(l.creation, ordre++, "CREATION");
        creation.rayon = l.rayon;
        creation.reserve = l.reserve;
        creation.rayonAvant = l.rayon;
        creation.reserveAvant = l.reserve;
        creation.logins.add(l.createur == null ? "" : l.createur);
        creation.quoi = "Création de la suggestion " + (l.reference == null ? "" : l.reference) + " : proposé "
                + l.propose + " (rayon " + l.rayon + ", réserve " + l.reserve + ", objectif " + l.objectif + ")";
        etapes.add(creation);
        /*
         * Tentatives de traitement : toutes celles gardees en base ; une reussite deja montree par son mouvement de
         * reserve n'est pas repetee. Ligne d'avant la table des tentatives : seul l'echec courant est connu.
         */
        for (Tentative tt : l.tentatives) {
            if (tt.mouvementId != null && reservesContient(reserves, tt.mouvementId)) {
                continue;
            }
            Etape t = new Etape(tt.date, ordre++, "TRAITEMENT");
            t.logins.add(tt.login);
            if (TRAITEMENT_OK.equals(tt.etat)) {
                t.quoi = "Traitement de la suggestion : " + boites(tt.qteDeplacee) + " déplacée(s)";
            } else {
                t.quoi = "Traitement de la suggestion : "
                        + (CODE_RIEN_A_ENVOYER.equals(tt.code) ? "sans objet" : "échec")
                        + (tt.motif.isEmpty() ? "" : " — " + tt.motif);
            }
            etapes.add(t);
        }
        boolean echoue = l.tentatives.isEmpty() && TRAITEMENT_ECHEC.equals(l.etat) && l.dateTraitement != null;
        if (echoue) {
            Etape t = new Etape(l.dateTraitement, ordre++, "TRAITEMENT");
            t.logins.add(l.traitant == null ? "" : l.traitant);
            t.quoi = "Traitement de la suggestion : "
                    + (CODE_RIEN_A_ENVOYER.equals(l.codeEchec) ? "sans objet" : "échec")
                    + (l.motifLigne == null || l.motifLigne.isEmpty() ? "" : " — " + l.motifLigne);
            etapes.add(t);
        }
        // ordre chronologique ; a la meme seconde, l'ordre de lecture (mouvements avant creation, creation avant
        // tentative de traitement)
        etapes.sort((a, b) -> {
            int c = compare(a.date, b.date);
            return c != 0 ? c : Integer.compare(a.ordre, b.ordre);
        });
        etapes = ordonnerMemeSeconde(etapes);

        // reserve de depart : avant le premier mouvement de reserve, sinon celle de la creation
        Integer reserve = null;
        for (Etape e : etapes) {
            if (e.mvt != null) {
                reserve = e.mvt.reserveAvant;
                break;
            }
            if ("CREATION".equals(e.sorte)) {
                reserve = e.reserve;
                break;
            }
        }
        Integer rayon = null;
        List<Etape> lignes = new ArrayList<>();
        for (Etape e : etapes) {
            if (e.reserve != null) {
                reserve = e.reserve;
            } else {
                e.reserve = reserve;
            }
            if (e.rayon != null) {
                rayon = e.rayon;
            } else {
                e.rayon = rayon;
            }
            Etape der = lignes.isEmpty() ? null : lignes.get(lignes.size() - 1);
            if ("VENTE".equals(e.sorte) && der != null && "VENTE".equals(der.sorte)) {
                der.fin = e.date;
                der.qte += e.qte;
                der.nombre += 1;
                der.rayon = e.rayon;
                der.reserve = e.reserve;
                der.logins.addAll(e.logins);
                continue;
            }
            lignes.add(e);
        }

        JSONArray tableau = new JSONArray();
        for (Etape e : lignes) {
            if ("VENTE".equals(e.sorte)) {
                e.quoi = (e.nombre > 1 ? "Ventes : " : "Vente : ") + boites(e.qte)
                        + (e.nombre > 1 ? " en " + e.nombre + " ventes" : "");
            }
            List<String> logins = new ArrayList<>();
            for (String s : e.logins) {
                if (s != null && !s.isEmpty()) {
                    logins.add(s);
                }
            }
            tableau.put(new JSONObject().put("date", date(e.date) + (e.fin != null ? " → " + date(e.fin) : ""))
                    .put("quoi", e.quoi).put("operateur", String.join(", ", logins))
                    .put("rayon", e.rayon == null ? JSONObject.NULL : e.rayon)
                    .put("reserve", e.reserve == null ? JSONObject.NULL : e.reserve).put("sorte", e.sorte));
        }
        if (l.masques > 0) {
            tableau = prefixer(
                    new JSONObject().put("date", lignes.isEmpty() ? "" : date(lignes.get(0).date))
                            .put("quoi", "… " + l.masques
                                    + " mouvement(s) plus ancien(s) non affiché(s) : seuls les plus récents le sont")
                            .put("operateur", "").put("rayon", JSONObject.NULL).put("reserve", JSONObject.NULL)
                            .put("sorte", "MASQUES"),
                    tableau);
        }
        return new JSONObject().put("lignes", tableau).put("conclusion", conclusion(l, lignes)).put("masques",
                l.masques);
    }

    private static JSONArray prefixer(JSONObject premier, JSONArray reste) {
        JSONArray a = new JSONArray().put(premier);
        for (int i = 0; i < reste.length(); i++) {
            a.put(reste.get(i));
        }
        return a;
    }

    private static boolean reservesContient(List<MouvementReserve> reserves, String id) {
        for (MouvementReserve m : reserves) {
            if (id.equals(m.id)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Les dates sont a la seconde : plusieurs etapes peuvent tomber sur la meme. Dans ce cas, l'ordre suit la
     * continuite des stocks (une etape vient apres celle qui a laisse le rayon et la reserve qu'elle trouve) ; a
     * defaut, l'ordre de lecture. Les etapes de secondes differentes ne bougent jamais.
     */
    /**
     * Ordre du groupe ou chaque etape part du stock laisse par la precedente (premiere solution dans l'ordre de
     * lecture), ou null s'il n'y en a pas. Stock de depart inconnu : la premiere etape est libre.
     */
    private static List<Etape> chaine(List<Etape> groupe, Integer rayon, Integer reserve) {
        List<Etape> chemin = new ArrayList<>();
        return chercher(groupe, new boolean[groupe.size()], chemin, rayon, reserve) ? chemin : null;
    }

    private static boolean chercher(List<Etape> groupe, boolean[] pris, List<Etape> chemin, Integer rayon,
            Integer reserve) {
        if (chemin.size() == groupe.size()) {
            return true;
        }
        for (int k = 0; k < groupe.size(); k++) {
            if (pris[k]) {
                continue;
            }
            Etape e = groupe.get(k);
            boolean suit = (rayon == null || e.rayonAvant == null || e.rayonAvant.equals(rayon))
                    && (reserve == null || e.reserveAvant == null || e.reserveAvant.equals(reserve));
            if (!suit) {
                continue;
            }
            pris[k] = true;
            chemin.add(e);
            if (chercher(groupe, pris, chemin, e.rayon != null ? e.rayon : rayon,
                    e.reserve != null ? e.reserve : reserve)) {
                return true;
            }
            chemin.remove(chemin.size() - 1);
            pris[k] = false;
        }
        return false;
    }

    /**
     * Volume borne : quand une des deux listes (chronologiques) est tronquee, les deux sont coupees a la meme date (la
     * plus recente des deux premieres dates affichees), sinon les etapes plus anciennes montreraient une reserve ou un
     * rayon faux. Retire aussi les etapes a la date de coupure ; rend le nombre d'etapes retirees.
     */
    static int coupureCommune(List<MouvementReserve> reserves, boolean reservesTronquees, List<MouvementRayon> rayons,
            boolean rayonsTronques) {
        Date coupure = null;
        if (reservesTronquees && !reserves.isEmpty()) {
            coupure = reserves.get(0).date;
        }
        if (rayonsTronques && !rayons.isEmpty() && (coupure == null || compare(rayons.get(0).date, coupure) > 0)) {
            coupure = rayons.get(0).date;
        }
        if (coupure == null) {
            return 0;
        }
        final Date c = coupure;
        int avant = reserves.size() + rayons.size();
        reserves.removeIf(m -> compare(m.date, c) <= 0);
        rayons.removeIf(m -> compare(m.date, c) <= 0);
        return avant - reserves.size() - rayons.size();
    }

    /** Le stock de depart de e est-il exactement celui que laisse une autre etape du groupe ? */
    private static boolean laisseeParUneAutre(Etape e, List<Etape> groupe) {
        for (Etape o : groupe) {
            if (o != e && o.rayonAvant != null && e.rayonAvant != null && e.rayonAvant.equals(o.rayon)
                    && !e.rayonAvant.equals(o.rayonAvant)
                    && (e.reserveAvant == null || o.reserve == null || e.reserveAvant.equals(o.reserve))) {
                return true;
            }
        }
        return false;
    }

    private static List<Etape> ordonnerMemeSeconde(List<Etape> triees) {
        List<Etape> out = new ArrayList<>(triees.size());
        Integer rayon = null;
        Integer reserve = null;
        int i = 0;
        while (i < triees.size()) {
            int j = i + 1;
            while (j < triees.size() && compare(triees.get(j).date, triees.get(i).date) == 0) {
                j++;
            }
            List<Etape> groupe = new ArrayList<>(triees.subList(i, j));
            // d'abord une chaine entiere (recherche avec retour arriere, petits groupes) ; a defaut, pas a pas
            List<Etape> chaine = groupe.size() > 1 && groupe.size() <= 8 ? chaine(groupe, rayon, reserve) : null;
            if (chaine != null) {
                groupe = chaine;
                for (Etape e : chaine) {
                    out.add(e);
                    if (e.rayon != null) {
                        rayon = e.rayon;
                    }
                    if (e.reserve != null) {
                        reserve = e.reserve;
                    }
                }
                groupe = new ArrayList<>();
            }
            while (!groupe.isEmpty()) {
                Etape choisie = null;
                if (groupe.size() > 1) {
                    // 1) celle qui part du stock laisse par l'etape precedente ; 2) a defaut (stock encore inconnu),
                    // celle dont le stock de depart n'est laisse par aucune autre etape de la meme seconde
                    for (int passe = 0; passe < 2 && choisie == null; passe++) {
                        for (Etape e : groupe) {
                            boolean contrainte = e.rayonAvant != null || e.reserveAvant != null;
                            boolean ok = passe == 0 ? (rayon != null || reserve != null)
                                    && (rayon == null || e.rayonAvant == null || e.rayonAvant.equals(rayon))
                                    && (reserve == null || e.reserveAvant == null || e.reserveAvant.equals(reserve))
                                    : !laisseeParUneAutre(e, groupe);
                            if (contrainte && ok) {
                                choisie = e;
                                break;
                            }
                        }
                    }
                }
                if (choisie == null) {
                    choisie = groupe.get(0);
                }
                groupe.remove(choisie);
                out.add(choisie);
                if (choisie.rayon != null) {
                    rayon = choisie.rayon;
                }
                if (choisie.reserve != null) {
                    reserve = choisie.reserve;
                }
            }
            i = j;
        }
        return out;
    }

    private static final String TRAITEMENT_ECHEC = "ECHEC";
    private static final String TRAITEMENT_OK = "TRAITEE";

    private static String conclusion(Ligne l, List<Etape> lignes) {
        List<String> phrases = new ArrayList<>();
        // ventes sur un rayon vide
        Integer plusBas = null;
        for (Etape e : lignes) {
            if ("VENTE".equals(e.sorte) && e.rayon != null && e.rayon < 0 && (plusBas == null || e.rayon < plusBas)) {
                plusBas = e.rayon;
            }
        }
        if (plusBas != null) {
            phrases.add("Le rayon est descendu jusqu'à " + plusBas + " : " + boites(-plusBas)
                    + " vendue(s) de plus qu'il n'en contenait.");
        }
        boolean rayonVersReserve = TSuggestionReserve.CATEGORIE_RESERVE.equals(l.categorie);
        // mouvements depuis la creation, hors traitement de la suggestion
        List<Etape> apres = new ArrayList<>();
        boolean vuCreation = false;
        for (Etape e : lignes) {
            if ("CREATION".equals(e.sorte)) {
                vuCreation = true;
            } else if (vuCreation && !"TRAITEMENT".equals(e.sorte)) {
                apres.add(e);
            }
        }
        if (apres.isEmpty()) {
            phrases.add("Aucun mouvement depuis la création de la suggestion : la proposition est restée valable.");
        }
        if (TRAITEMENT_OK.equals(l.etat)) {
            phrases.add("La ligne a été traitée" + (l.dateTraitement != null ? " le " + date(l.dateTraitement) : "")
                    + " : " + boites(l.deplacee) + " déplacée(s).");
            return String.join(" ", phrases);
        }
        if (rayonVersReserve) {
            int rayonMaintenant = l.rayonActuel != null ? l.rayonActuel
                    : (lignes.isEmpty() || lignes.get(lignes.size() - 1).rayon == null ? l.rayon
                            : lignes.get(lignes.size() - 1).rayon);
            int surplus = rayonMaintenant - l.objectif;
            if (surplus <= 0) {
                phrases.add("Le rayon (" + rayonMaintenant + ") ne dépasse plus l'objectif (" + l.objectif
                        + ") : rien à ranger en réserve.");
            } else {
                phrases.add("Le rayon (" + rayonMaintenant + ") dépasse l'objectif (" + l.objectif + ") de " + surplus
                        + " : " + surplus + " peuvent être rangées en réserve.");
            }
            return String.join(" ", phrases);
        }
        // reserve -> rayon : le dernier mouvement qui a baisse la reserve depuis la creation
        Etape baisse = null;
        for (Etape e : apres) {
            if (e.mvt != null && e.mvt.reserveApres < e.mvt.reserveAvant) {
                baisse = e;
            }
        }
        int reserveMaintenant = l.reserveActuel != null ? l.reserveActuel
                : (lignes.isEmpty() || lignes.get(lignes.size() - 1).reserve == null ? l.reserve
                        : lignes.get(lignes.size() - 1).reserve);
        if (baisse != null) {
            MouvementReserve m = baisse.mvt;
            if (TMouvementReserve.TYPE_REASSORT.equals(m.type)) {
                phrases.add("Le réappro rayon du " + date(m.date) + " (" + boites(m.qte)
                        + (m.login.isEmpty() ? "" : ", par " + m.login)
                        + ") a déjà pris la réserve : elle est passée à " + m.reserveApres + ".");
            } else {
                List<String> precisions = new ArrayList<>();
                if (!m.inventaire() && !m.motif.isEmpty()) {
                    precisions.add(m.motif);
                }
                if (!m.login.isEmpty()) {
                    precisions.add(m.login);
                }
                phrases.add((m.inventaire() ? "L'inventaire de réserve du " : "L'ajustement réserve du ") + date(m.date)
                        + (precisions.isEmpty() ? "" : " (" + String.join(", ", precisions) + ")")
                        + " a mis la réserve à " + m.reserveApres + ".");
            }
        }
        int aEnvoyer = l.retenue;
        if (aEnvoyer <= 0) {
            phrases.add("La quantité retenue est 0 : rien à envoyer.");
        } else if (reserveMaintenant <= 0) {
            phrases.add("La réserve est à 0 : rien à envoyer.");
        } else if (reserveMaintenant < aEnvoyer) {
            phrases.add("La réserve ne contient plus que " + reserveMaintenant + " : seulement " + reserveMaintenant
                    + " peuvent être envoyées sur les " + aEnvoyer + " retenues.");
        } else if (!apres.isEmpty()) {
            phrases.add(
                    "La réserve (" + reserveMaintenant + ") permet toujours d'envoyer les " + aEnvoyer + " retenues.");
        }
        return String.join(" ", phrases);
    }

    private static int compare(Date a, Date b) {
        if (a == null) {
            return b == null ? 0 : -1;
        }
        return b == null ? 1 : a.compareTo(b);
    }

    private static String premiereMajuscule(String s) {
        if (s == null || s.isEmpty()) {
            return "Mouvement";
        }
        String b = s.trim().toLowerCase();
        return Character.toUpperCase(b.charAt(0)) + b.substring(1);
    }
}
