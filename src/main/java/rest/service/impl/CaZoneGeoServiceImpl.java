package rest.service.impl;

import dal.TUser;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.CaZoneGeoService;
import static rest.service.CaZoneGeoService.Regroupement.FAMILLE;
import static rest.service.CaZoneGeoService.Regroupement.GAMME;
import static rest.service.CaZoneGeoService.Regroupement.LABORATOIRE;
import static rest.service.CaZoneGeoService.Regroupement.ZONE_FAMILLE;
import util.CalculMarge;
import util.DateConverter;
import util.PeriodesCa;
import util.PeriodesCa.Granularite;
import util.PeriodesCa.Tranche;

/**
 * Meme perimetre de chiffre d'affaires que les statistiques par famille d'articles ({@link FamilleArticleServiceImpl})
 * : ventes cloturees, non annulees, a montant positif, hors depot extension, de l'emplacement de l'utilisateur, datees
 * par dt_UPDATED ; montant net TTC de la ligne = prix - remise. La zone geographique est celle du produit
 * (t_famille.lg_ZONE_GEO_ID), la famille celle du produit egalement.
 */
@Stateless
public class CaZoneGeoServiceImpl implements CaZoneGeoService {

    private static final Logger LOG = Logger.getLogger(CaZoneGeoServiceImpl.class.getName());
    static final String SANS_ZONE = "Sans zone";
    static final String SANS_FAMILLE = "Sans famille";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @javax.annotation.Resource
    private javax.ejb.SessionContext contexte;

    @javax.ejb.EJB
    private VersionsMoisService versionsMois;

    /**
     * Plan du 29/11, point 1 (« comme le menu pilotage ») : les lignes des morceaux de mois deja passes, reprises tant
     * qu'aucune de leurs ventes, ni aucun libelle ou rangement de produit, n'a change (migration V7.6.48).
     */
    static final MoisClos.Cache<List<Object[]>> MORCEAUX_GARDES = new MoisClos.Cache<>(5000);

    @Override
    public JSONObject chiffreAffaires(TUser utilisateur, CaZoneGeoService.Filtres filtres) {
        JSONObject json = new JSONObject();
        try {
            LocalDate aujourdhui = LocalDate.now();
            List<Tranche> tranches = PeriodesCa.tranches(filtres.getTypePeriode(), filtres.getDebut(), filtres.getFin(),
                    aujourdhui);
            Granularite granularite = PeriodesCa.granularite(filtres.getTypePeriode(), filtres.getDebut(),
                    filtres.getFin());
            if (tranches.isEmpty()) {
                return json.put("success", true).put("total", 0).put("data", new JSONArray()).put("tranches",
                        new JSONArray());
            }
            LocalDate debut = tranches.get(0).getDebut();
            LocalDate fin = tranches.get(tranches.size() - 1).getFin();
            String emplacementId = utilisateur.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

            // STRAIGHT_JOIN + FORCE INDEX : sur une base d'officine (1,2 million de ventes), l'optimiseur partait
            // de la table des utilisateurs et relisait TOUTES les ventes de chacun (78 000 par utilisateur) pour ne
            // garder que la periode : 8 secondes. On lui impose de partir des ventes de la periode, par l'index
            // (str_STATUT, dt_UPDATED) pose par la migration V6.2.9, puis de joindre lignes, utilisateur, produit.
            StringBuilder sql = new StringBuilder("SELECT STRAIGHT_JOIN f.lg_ZONE_GEO_ID, z.str_LIBELLEE,")
                    .append(" f.lg_FAMILLEARTICLE_ID, fa.str_LIBELLE, ")
                    .append(granularite.expressionSql("p.dt_UPDATED")).append(" AS tranche,")
                    .append(" SUM(d.int_PRICE - IFNULL(d.int_PRICE_REMISE, 0)) AS ca, SUM(d.int_QUANTITY) AS qte,")
                    // Point 19 : de quoi calculer la marge selon la formule unique (util.CalculMarge),
                    // celle de l'ecran « Marge sur produits ». Le prix d'achat pris est celui FIGE sur la
                    // ligne de vente, jamais le prix courant de la fiche article.
                    .append(" SUM(IFNULL(d.montantTva, 0)) AS tva,")
                    .append(" SUM(IFNULL(d.prixAchat, 0) * d.int_QUANTITY) AS achat,")
                    .append(" SUM(IFNULL(d.int_PRICE_REMISE, 0)) AS remise,")
                    // Retours du 12/09 (point 9) : la gamme et le laboratoire de la fiche, pour les onglets dedies
                    .append(" f.gamme_id, g.libelle AS gamme, f.laboratoire_id, lb.libelle AS laboratoire")
                    .append(" FROM t_preenregistrement p FORCE INDEX (idx_preenr_statut_date)")
                    .append(" INNER JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID")
                    .append(" INNER JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID")
                    .append(" INNER JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID")
                    .append(" LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID")
                    .append(" LEFT JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID")
                    .append(" LEFT JOIN gamme_produit g ON g.id = f.gamme_id")
                    .append(" LEFT JOIN laboratoire lb ON lb.id = f.laboratoire_id")
                    // Borne haute exclusive au lendemain : un intervalle sur la colonne elle-meme, que l'index
                    // sur dt_UPDATED sait servir. DATE(p.dt_UPDATED) BETWEEN ... obligeait a lire toutes les ventes.
                    .append(" WHERE p.str_STATUT = ?4 AND p.dt_UPDATED >= ?1 AND p.dt_UPDATED < ?2")
                    .append(" AND u.lg_EMPLACEMENT_ID = ?3 AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0")
                    .append(" AND p.lg_TYPE_VENTE_ID <> ?5");
            // Filtres facultatifs, numerotes a la suite des cinq parametres fixes (retours du 12/09 : gamme et
            // laboratoire en plus de la zone et de la famille)
            List<String> valeursFiltres = new ArrayList<>();
            /* 13/10 : rayons, familles et grossistes coches (plusieurs possibles, un seul comme avant) */
            util.FiltreListe.ajouter(sql, "f.lg_ZONE_GEO_ID", filtres.getZoneId(), valeursFiltres, 6);
            util.FiltreListe.ajouter(sql, "f.lg_FAMILLEARTICLE_ID", filtres.getFamilleId(), valeursFiltres, 6);
            util.FiltreListe.ajouter(sql, "f.lg_GROSSISTE_ID", filtres.getGrossisteId(), valeursFiltres, 6);
            String[][] filtresFacultatifs = { { "f.gamme_id", filtres.getGammeId() },
                    { "f.laboratoire_id", filtres.getLaboratoireId() } };
            for (String[] f : filtresFacultatifs) {
                if (estRenseigne(f[1])) {
                    valeursFiltres.add(f[1]);
                    sql.append(" AND ").append(f[0]).append(" = ?").append(5 + valeursFiltres.size());
                }
            }
            sql.append(" GROUP BY f.lg_ZONE_GEO_ID, z.str_LIBELLEE, f.lg_FAMILLEARTICLE_ID, fa.str_LIBELLE, tranche,")
                    .append(" f.gamme_id, g.libelle, f.laboratoire_id, lb.libelle");
            List<Object> parametres = new ArrayList<>();
            parametres.add(emplacementId);
            parametres.add(DateConverter.STATUT_IS_CLOSED);
            parametres.add(DateConverter.DEPOT_EXTENSION);
            parametres.addAll(valeursFiltres);
            List<Object[]> lignesSql = lignesParMorceaux(sql.toString(), parametres, debut, fin);

            Map<String, Ligne> lignes = new LinkedHashMap<>();
            long totalTva = 0;
            long totalAchat = 0;
            Map<String, Long> totauxTranches = new LinkedHashMap<>();
            for (Tranche t : tranches) {
                totauxTranches.put(t.getCle(), 0L);
            }
            for (Object[] r : lignesSql) {
                String zoneId = texte(r[0]);
                String zone = texte(r[1]).isEmpty() ? SANS_ZONE : texte(r[1]);
                String familleId = texte(r[2]);
                String famille = texte(r[3]).isEmpty() ? SANS_FAMILLE : texte(r[3]);
                String tranche = texte(r[4]);
                long ca = r[5] == null ? 0 : ((Number) r[5]).longValue();
                long qte = r[6] == null ? 0 : ((Number) r[6]).longValue();
                long tva = r[7] == null ? 0 : ((Number) r[7]).longValue();
                long achat = r[8] == null ? 0 : ((Number) r[8]).longValue();
                long remise = r[9] == null ? 0 : ((Number) r[9]).longValue();
                String gammeId = texte(r[10]);
                String gamme = texte(r[11]).isEmpty() ? SANS_GAMME : texte(r[11]);
                String laboId = texte(r[12]);
                String labo = texte(r[13]).isEmpty() ? SANS_LABORATOIRE : texte(r[13]);
                if (!totauxTranches.containsKey(tranche)) {
                    continue; // hors des tranches (ne devrait pas arriver, les bornes SQL sont celles des tranches)
                }
                String cle;
                switch (filtres.getRegroupement()) {
                case FAMILLE:
                    cle = "F|" + familleId;
                    break;
                case ZONE_FAMILLE:
                    cle = "Z|" + zoneId + "|F|" + familleId;
                    break;
                case GAMME:
                    cle = "G|" + gammeId;
                    break;
                case LABORATOIRE:
                    cle = "L|" + laboId;
                    break;
                default:
                    cle = "Z|" + zoneId;
                    break;
                }
                Ligne ligne = lignes.computeIfAbsent(cle, k -> new Ligne(filtres.getRegroupement(), zoneId, zone,
                        familleId, famille, gammeId, gamme, laboId, labo));
                ligne.montants.merge(tranche, ca, Long::sum);
                ligne.quantites.merge(tranche, qte, Long::sum);
                ligne.total += ca;
                /*
                 * « ca » est le montant remise deduite : le hors taxes s'obtient en retirant la seule TVA. On cumule
                 * donc separement TVA et achat, la marge etant calculee une fois les cumuls faits - additionner des
                 * marges arrondies ligne a ligne ne donnerait pas le meme total.
                 */
                ligne.tva += tva;
                ligne.achat += achat;
                ligne.remise += remise;
                totalTva += tva;
                totalAchat += achat;
                totauxTranches.merge(tranche, ca, Long::sum);
            }
            List<Ligne> triees = new ArrayList<>(lignes.values());
            triees.sort((a, b) -> Long.compare(b.total, a.total));

            JSONArray data = new JSONArray();
            long totalGeneral = 0;
            String premiereCle = tranches.get(0).getCle();
            String derniereCle = tranches.get(tranches.size() - 1).getCle();
            for (Ligne l : triees) {
                JSONObject o = new JSONObject().put("zoneId", l.zoneId).put("zone", l.zone)
                        .put("familleId", l.familleId).put("famille", l.famille).put("libelle", l.libelle())
                        .put("gammeId", l.gammeId).put("gamme", l.gamme).put("laboratoireId", l.laboId)
                        .put("laboratoire", l.labo).put("total", l.total)
                        // Marge en valeur et en pourcentage, formule unique documentee dans util.CalculMarge.
                        .put("montantHt", l.montantHt()).put("achat", l.achat).put("tva", l.tva).put("marge", l.marge())
                        .put("pourcentageMarge", l.pourcentageMarge());
                String clePrecedente = null;
                for (Tranche t : tranches) {
                    o.put("t_" + t.getCle(), l.montants.getOrDefault(t.getCle(), 0L));
                    o.put("q_" + t.getCle(), l.quantites.getOrDefault(t.getCle(), 0L));
                    // Evolution de tranche en tranche (de tel mois a tel mois) : par rapport a la tranche precedente
                    o.put("e_" + t.getCle(), clePrecedente == null ? JSONObject.NULL : evolution(
                            l.montants.getOrDefault(clePrecedente, 0L), l.montants.getOrDefault(t.getCle(), 0L)));
                    clePrecedente = t.getCle();
                }
                o.put("evolution",
                        evolution(l.montants.getOrDefault(premiereCle, 0L), l.montants.getOrDefault(derniereCle, 0L)));
                totalGeneral += l.total;
                data.put(o);
            }
            JSONArray tranchesJson = new JSONArray();
            for (Tranche t : tranches) {
                // « enCours » dit que la tranche n'est pas terminee. Sans lui, l'ecran presenterait
                // septembre entame a cote d'aout complet comme deux mois comparables, et l'officine
                // lirait un effondrement du chiffre d'affaires le 2 du mois.
                tranchesJson.put(new JSONObject().put("cle", t.getCle()).put("libelle", t.getLibelle())
                        .put("debut", t.getDebut().toString()).put("fin", t.getFin().toString())
                        .put("enCours", t.isEnCours()));
            }
            JSONObject totaux = new JSONObject();
            totauxTranches.forEach(totaux::put);
            JSONObject evolutionsTranches = new JSONObject();
            String precedente = null;
            for (Tranche t : tranches) {
                evolutionsTranches.put(t.getCle(),
                        precedente == null ? JSONObject.NULL : evolution(totauxTranches.getOrDefault(precedente, 0L),
                                totauxTranches.getOrDefault(t.getCle(), 0L)));
                precedente = t.getCle();
            }
            long htGeneral = totalGeneral - totalTva;
            long margeGenerale = htGeneral - totalAchat;
            json.put("margeGenerale", margeGenerale).put("montantHtGeneral", htGeneral).put("achatGeneral", totalAchat)
                    .put("pourcentageMargeGeneral", util.CalculMarge.pourcentage(margeGenerale, htGeneral));
            json.put("success", true).put("data", data).put("total", data.length()).put("tranches", tranchesJson)
                    .put("granularite", granularite.name()).put("totauxTranches", totaux)
                    .put("evolutionsTranches", evolutionsTranches).put("totalGeneral", totalGeneral)
                    .put("debut", debut.toString()).put("fin", fin.toString())
                    .put("evolutionGenerale", evolution(totauxTranches.getOrDefault(premiereCle, 0L),
                            totauxTranches.getOrDefault(derniereCle, 0L)));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "chiffreAffaires zone geo", e);
            json.put("success", false).put("msg", "Le calcul du chiffre d'affaires a échoué")
                    .put("data", new JSONArray()).put("total", 0);
        }
        return json;
    }

    /**
     * Demande du 29/11 (3 dernieres annees : 18 a 23 s chez appaul) : la periode est decoupee en morceaux disjoints de
     * mois entiers, lus EN MEME TEMPS (chacun sur son fil et sa connexion), puis les lignes de meme regroupement (zone,
     * famille, tranche, gamme, laboratoire) sont additionnees colonne par colonne. La requete n'est faite que de sommes
     * et chaque vente n'a qu'une date : la reunion des morceaux donne exactement les sommes d'une requete unique, avant
     * toute conversion. Une periode de moins de quatre mois reste lue d'un seul tenant.
     */
    List<Object[]> lignesParMorceaux(String sql, List<Object> parametres, LocalDate debut, LocalDate fin) {
        // Plan du 29/11, point 1 : la periode est coupee a la limite des mois repris ; chaque morceau d'avant la limite
        // dont aucun mois n'a change est repris tel quel, les autres sont lus. Empreinte prise AVANT la lecture.
        Map<String, Long> versions = versionsDesMois();
        LocalDate aujourdhui = LocalDate.now();
        List<LocalDate[]> morceaux = versions == null ? morceaux(debut, fin)
                : morceaux(debut, fin, MoisClos.limite(aujourdhui));
        String[] cles = new String[morceaux.size()];
        String[] empreintes = new String[morceaux.size()];
        List<List<Object[]>> repris = new ArrayList<>();
        for (int i = 0; i < morceaux.size(); i++) {
            LocalDate[] m = morceaux.get(i);
            List<Object[]> r = null;
            if (versions != null && MoisClos.clos(m[1], aujourdhui)) {
                cles[i] = "ca|" + sql + "|" + parametres + "|" + m[0] + "|" + m[1];
                empreintes[i] = MoisClos.empreinte(versions, m[0], m[1]);
                r = copie(MORCEAUX_GARDES.lire(cles[i], empreintes[i]));
            }
            repris.add(r);
        }
        if (morceaux.size() == 1) {
            if (repris.get(0) != null) {
                return repris.get(0);
            }
            List<Object[]> r = lignes(sql, parametres, debut, fin);
            garder(cles[0], empreintes[0], r);
            return r;
        }
        CaZoneGeoService moiMeme = null;
        try {
            moiMeme = contexte.getBusinessObject(CaZoneGeoService.class);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "lecture en parallele impossible, lecture d'un seul tenant", e);
        }
        List<java.util.concurrent.Future<List<Object[]>>> attentes = new ArrayList<>();
        for (int i = 0; i < morceaux.size(); i++) {
            LocalDate[] m = morceaux.get(i);
            java.util.concurrent.Future<List<Object[]>> attente = null;
            if (moiMeme != null && repris.get(i) == null) {
                try {
                    attente = moiMeme.lignesAsync(sql, parametres, m[0], m[1]);
                } catch (RuntimeException e) {
                    LOG.log(Level.WARNING, "lancement en parallele impossible, morceau lu ici", e);
                }
            }
            attentes.add(attente);
        }
        List<List<Object[]>> resultats = new ArrayList<>();
        for (int i = 0; i < morceaux.size(); i++) {
            if (repris.get(i) != null) {
                resultats.add(repris.get(i));
                continue;
            }
            List<Object[]> r = null;
            if (attentes.get(i) != null) {
                try {
                    r = attentes.get(i).get(30, java.util.concurrent.TimeUnit.MINUTES);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(e);
                } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException e) {
                    LOG.log(Level.WARNING, "morceau en echec, relu ici", e);
                }
            }
            List<Object[]> lu = r != null ? r : lignes(sql, parametres, morceaux.get(i)[0], morceaux.get(i)[1]);
            garder(cles[i], empreintes[i], lu);
            resultats.add(lu);
        }
        return fusionner(resultats);
    }

    /** Versions des mois passes ; null (rien n'est repris, decoupage d'avant) si le journal est illisible. */
    private Map<String, Long> versionsDesMois() {
        try {
            return versionsMois == null ? null : versionsMois.versions();
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "versions des mois illisibles, rien n'est repris", e);
            return null;
        }
    }

    private static void garder(String cle, String empreinte, List<Object[]> lignes) {
        if (cle != null && lignes != null) {
            MORCEAUX_GARDES.garder(cle, empreinte, copie(lignes));
        }
    }

    /** Copie ligne a ligne : un resultat garde n'est jamais modifie par celui qui le lit. */
    static List<Object[]> copie(List<Object[]> lignes) {
        if (lignes == null) {
            return null;
        }
        List<Object[]> c = new ArrayList<>(lignes.size());
        for (Object[] r : lignes) {
            c.add(r.clone());
        }
        return c;
    }

    /**
     * Plan du 29/11, point 1 : les morceaux d'avant la limite des mois repris (decoupes comme avant), puis la fin de la
     * periode d'un seul tenant. Morceaux disjoints et jointifs, de debut a fin.
     */
    static List<LocalDate[]> morceaux(LocalDate debut, LocalDate fin, LocalDate limite) {
        if (limite == null || !debut.isBefore(limite) || fin.isBefore(limite)) {
            return morceaux(debut, fin);
        }
        List<LocalDate[]> m = new ArrayList<>(morceaux(debut, limite.minusDays(1)));
        m.add(new LocalDate[] { limite, fin });
        return m;
    }

    /** Les colonnes sommees de la requete du chiffre d'affaires (ca, qte, tva, achat, remise) ; les autres la cle. */
    static final int PREMIERE_SOMME = 5;
    static final int DERNIERE_SOMME = 9;

    /** Les lignes de meme cle (toutes les colonnes hors sommes) additionnees, a la maniere d'un SUM en SQL. */
    static List<Object[]> fusionner(List<List<Object[]>> resultats) {
        Map<List<Object>, Object[]> parCle = new LinkedHashMap<>();
        for (List<Object[]> lignes : resultats) {
            for (Object[] r : lignes) {
                List<Object> cle = new ArrayList<>();
                for (int i = 0; i < r.length; i++) {
                    if (i < PREMIERE_SOMME || i > DERNIERE_SOMME) {
                        cle.add(r[i]);
                    }
                }
                Object[] cumul = parCle.get(cle);
                if (cumul == null) {
                    parCle.put(cle, r.clone());
                    continue;
                }
                for (int i = PREMIERE_SOMME; i <= DERNIERE_SOMME; i++) {
                    cumul[i] = SourceBalance.sommeObjet(cumul[i], r[i]);
                }
            }
        }
        // Dans l'ordre que rend le GROUP BY d'une requete unique (cles croissantes, valeurs nulles d'abord, sans tenir
        // compte de la casse) : le libelle repris sur une ligne regroupee (la zone d'une ligne « par famille », par
        // exemple) est celui de la premiere ligne rencontree, il doit etre le meme qu'avant le decoupage.
        List<Object[]> resultat = new ArrayList<>(parCle.values());
        resultat.sort(CaZoneGeoServiceImpl::comparerCles);
        return resultat;
    }

    private static int comparerCles(Object[] a, Object[] b) {
        for (int i = 0; i < a.length; i++) {
            if (i >= PREMIERE_SOMME && i <= DERNIERE_SOMME) {
                continue;
            }
            if (a[i] == null || b[i] == null) {
                if (a[i] != b[i]) {
                    return a[i] == null ? -1 : 1;
                }
                continue;
            }
            int c = String.valueOf(a[i]).compareToIgnoreCase(String.valueOf(b[i]));
            if (c != 0) {
                return c;
            }
        }
        return 0;
    }

    /** Des morceaux de mois entiers, six au plus ; un seul pour moins de quatre mois. */
    static List<LocalDate[]> morceaux(LocalDate debut, LocalDate fin) {
        List<LocalDate[]> morceaux = new ArrayList<>();
        long mois = java.time.temporal.ChronoUnit.MONTHS.between(debut.withDayOfMonth(1), fin.withDayOfMonth(1)) + 1;
        if (mois < 4) {
            morceaux.add(new LocalDate[] { debut, fin });
            return morceaux;
        }
        long taille = (mois + 5) / 6;
        LocalDate d = debut;
        while (!d.isAfter(fin)) {
            LocalDate f = d.withDayOfMonth(1).plusMonths(taille).minusDays(1);
            if (f.isAfter(fin)) {
                f = fin;
            }
            morceaux.add(new LocalDate[] { d, f });
            d = f.plusDays(1);
        }
        return morceaux;
    }

    @javax.ejb.Asynchronous
    @Override
    public java.util.concurrent.Future<List<Object[]>> lignesAsync(String sql, List<Object> parametres, LocalDate debut,
            LocalDate fin) {
        return new javax.ejb.AsyncResult<>(lignes(sql, parametres, debut, fin));
    }

    /** La requete du chiffre d'affaires sur [debut, fin] : parametres 3 et suivants dans l'ordre donne. */
    @SuppressWarnings("unchecked")
    private List<Object[]> lignes(String sql, List<Object> parametres, LocalDate debut, LocalDate fin) {
        Query requete = em.createNativeQuery(sql).setParameter(1, java.sql.Timestamp.valueOf(debut.atStartOfDay()))
                .setParameter(2, java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay()));
        for (int i = 0; i < parametres.size(); i++) {
            requete.setParameter(3 + i, parametres.get(i));
        }
        return requete.getResultList();
    }

    /**
     * Produits pris en compte dans une ligne de l'analyse (point 19).
     *
     * <p>
     * La requete reprend mot pour mot les criteres de l'analyse - memes bornes de dates, meme emplacement, memes
     * exclusions - et n'y ajoute que la zone et la famille de la ligne cliquee. C'est ce qui garantit que la somme des
     * montants du detail redonne exactement le total de la ligne : un detail qui ne se raccorde pas a son total ne sert
     * a rien.
     * </p>
     */
    @Override
    public JSONObject produitsDeLaLigne(TUser utilisateur, CaZoneGeoService.Filtres filtres, String zoneId,
            String familleId) {
        String gammeId = filtres.getLigneGammeId(), laboratoireId = filtres.getLigneLaboratoireId();
        JSONObject json = new JSONObject();
        try {
            List<Tranche> tranches = PeriodesCa.tranches(filtres.getTypePeriode(), filtres.getDebut(), filtres.getFin(),
                    LocalDate.now());
            if (tranches.isEmpty()) {
                return json.put("success", true).put("total", 0).put("data", new JSONArray());
            }
            LocalDate debut = tranches.get(0).getDebut();
            LocalDate fin = tranches.get(tranches.size() - 1).getFin();
            String emplacementId = utilisateur.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

            StringBuilder sql = new StringBuilder("SELECT STRAIGHT_JOIN f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME,")
                    .append(" SUM(IFNULL(d.prixAchat, 0) * d.int_QUANTITY) AS achat, SUM(d.int_QUANTITY) AS qte,")
                    .append(" SUM(d.int_PRICE - IFNULL(d.int_PRICE_REMISE, 0)) AS montant,")
                    .append(" SUM(IFNULL(d.montantTva, 0)) AS tva, SUM(IFNULL(d.int_PRICE_REMISE, 0)) AS remise")
                    .append(" FROM t_preenregistrement p FORCE INDEX (idx_preenr_statut_date)")
                    .append(" INNER JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID")
                    .append(" INNER JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID")
                    .append(" INNER JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID")
                    .append(" WHERE p.str_STATUT = ?4 AND p.dt_UPDATED >= ?1 AND p.dt_UPDATED < ?2")
                    .append(" AND u.lg_EMPLACEMENT_ID = ?3 AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0")
                    .append(" AND p.lg_TYPE_VENTE_ID <> ?5");
            /*
             * Les filtres de l'ecran s'appliquent AUSSI : le detail doit porter sur le meme perimetre que l'analyse
             * affichee, sans quoi on ouvrirait le detail d'une ligne filtree et l'on verrait des produits que le total
             * ne compte pas.
             */
            List<Object> supplementaires = new ArrayList<>();
            /* 13/10 : memes filtres multiples que le tableau (rayons, familles, grossistes coches) */
            util.FiltreListe.ajouter(sql, "f.lg_ZONE_GEO_ID", filtres.getZoneId(), supplementaires, 6);
            util.FiltreListe.ajouter(sql, "f.lg_FAMILLEARTICLE_ID", filtres.getFamilleId(), supplementaires, 6);
            util.FiltreListe.ajouter(sql, "f.lg_GROSSISTE_ID", filtres.getGrossisteId(), supplementaires, 6);
            // filtres gamme / laboratoire de l'onglet, puis gamme ou laboratoire de la LIGNE cliquee (retours du 12/09)
            String[][] parGammeLabo = { { "f.gamme_id", filtres.getGammeId() },
                    { "f.laboratoire_id", filtres.getLaboratoireId() }, { "f.gamme_id", gammeId },
                    { "f.laboratoire_id", laboratoireId } };
            for (int i = 0; i < parGammeLabo.length; i++) {
                String colonne = parGammeLabo[i][0], valeur = parGammeLabo[i][1];
                if (estRenseigne(valeur)) {
                    sql.append(" AND ").append(colonne).append(" = ?").append(6 + supplementaires.size());
                    supplementaires.add(valeur);
                } else if (i >= 2 && valeur != null && valeur.isEmpty()) {
                    sql.append(" AND (").append(colonne).append(" IS NULL OR ").append(colonne).append(" = '')");
                }
            }
            // Zone et famille de la LIGNE cliquee. La zone peut etre vide en base : « sans zone » est une ligne
            // comme une autre, et se retrouve par IS NULL plutot que par une egalite qui ne ramenerait rien.
            if (estRenseigne(zoneId)) {
                sql.append(" AND f.lg_ZONE_GEO_ID = ?").append(6 + supplementaires.size());
                supplementaires.add(zoneId);
            } else if (zoneId != null && zoneId.isEmpty()) {
                sql.append(" AND (f.lg_ZONE_GEO_ID IS NULL OR f.lg_ZONE_GEO_ID = '')");
            }
            if (estRenseigne(familleId)) {
                sql.append(" AND f.lg_FAMILLEARTICLE_ID = ?").append(6 + supplementaires.size());
                supplementaires.add(familleId);
            } else if (familleId != null && familleId.isEmpty()) {
                sql.append(" AND (f.lg_FAMILLEARTICLE_ID IS NULL OR f.lg_FAMILLEARTICLE_ID = '')");
            }
            sql.append(" GROUP BY f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME ORDER BY montant DESC");

            Query requete = em.createNativeQuery(sql.toString())
                    .setParameter(1, java.sql.Timestamp.valueOf(debut.atStartOfDay()))
                    .setParameter(2, java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay()))
                    .setParameter(3, emplacementId).setParameter(4, DateConverter.STATUT_IS_CLOSED)
                    .setParameter(5, DateConverter.DEPOT_EXTENSION);
            for (int i = 0; i < supplementaires.size(); i++) {
                requete.setParameter(6 + i, supplementaires.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> resultat = requete.getResultList();

            JSONArray data = new JSONArray();
            long totalMontant = 0;
            long totalAchat = 0;
            long totalTva = 0;
            long totalQte = 0;
            for (Object[] r : resultat) {
                long achat = r[3] == null ? 0 : ((Number) r[3]).longValue();
                long qte = r[4] == null ? 0 : ((Number) r[4]).longValue();
                long montant = r[5] == null ? 0 : ((Number) r[5]).longValue();
                long tva = r[6] == null ? 0 : ((Number) r[6]).longValue();
                long ht = montant - tva;
                data.put(new JSONObject().put("produitId", texte(r[0])).put("cip", texte(r[1]))
                        .put("designation", texte(r[2]))
                        // Prix unitaires : la moyenne sur la periode, le prix ayant pu changer entre deux ventes.
                        .put("prixAchat", qte == 0 ? 0 : Math.round((double) achat / qte))
                        .put("prixVente", qte == 0 ? 0 : Math.round((double) montant / qte)).put("quantite", qte)
                        .put("montant", montant).put("montantHt", ht).put("achat", achat).put("marge", ht - achat)
                        .put("pourcentageMarge", CalculMarge.pourcentage(ht - achat, ht)));
                totalMontant += montant;
                totalAchat += achat;
                totalTva += tva;
                totalQte += qte;
            }
            long htTotal = totalMontant - totalTva;
            json.put("success", true).put("data", data).put("total", data.length())
                    .put("totaux", new JSONObject().put("quantite", totalQte).put("montant", totalMontant)
                            .put("montantHt", htTotal).put("achat", totalAchat).put("marge", htTotal - totalAchat)
                            .put("pourcentageMarge", CalculMarge.pourcentage(htTotal - totalAchat, htTotal)))
                    .put("debut", debut.toString()).put("fin", fin.toString());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "detail d'une ligne de l'analyse du CA", e);
            json.put("success", false).put("msg", "Le détail de cette ligne n'a pas pu être calculé")
                    .put("data", new JSONArray()).put("total", 0);
        }
        return json;
    }

    /** Variation en pourcentage, arrondie a une decimale ; null quand il n'y a rien au depart. */
    static Object evolution(long premier, long dernier) {
        if (premier == 0) {
            return JSONObject.NULL;
        }
        return BigDecimal.valueOf(dernier - premier).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(premier), 1, RoundingMode.HALF_UP).doubleValue();
    }

    private static boolean estRenseigne(String valeur) {
        return valeur != null && !valeur.trim().isEmpty() && !"ALL".equalsIgnoreCase(valeur.trim());
    }

    private static final String SANS_GAMME = "Sans gamme";
    private static final String SANS_LABORATOIRE = "Sans laboratoire";

    private static String texte(Object o) {
        return o == null ? "" : o.toString().trim();
    }

    private static final class Ligne {

        final CaZoneGeoService.Regroupement regroupement;
        final String zoneId;
        final String zone;
        final String familleId;
        final String famille;
        final String gammeId;
        final String gamme;
        final String laboId;
        final String labo;
        final Map<String, Long> montants = new LinkedHashMap<>();
        final Map<String, Long> quantites = new LinkedHashMap<>();
        long total;
        /*
         * Cumuls servant la marge. « total » porte deja le montant remise deduite : le hors taxes s'en deduit en
         * retirant la TVA, sans retirer la remise une seconde fois.
         */
        long tva;
        long achat;
        long remise;

        long montantHt() {
            return total - tva;
        }

        long marge() {
            return montantHt() - achat;
        }

        double pourcentageMarge() {
            return util.CalculMarge.pourcentage(marge(), montantHt());
        }

        Ligne(CaZoneGeoService.Regroupement regroupement, String zoneId, String zone, String familleId, String famille,
                String gammeId, String gamme, String laboId, String labo) {
            this.regroupement = regroupement;
            this.zoneId = zoneId;
            this.zone = zone;
            this.familleId = familleId;
            this.famille = famille;
            this.gammeId = gammeId;
            this.gamme = gamme;
            this.laboId = laboId;
            this.labo = labo;
        }

        String libelle() {
            switch (regroupement) {
            case FAMILLE:
                return famille;
            case GAMME:
                return gamme;
            case LABORATOIRE:
                return labo;
            case ZONE_FAMILLE:
                return zone + " / " + famille;
            default:
                return zone;
            }
        }
    }
}
