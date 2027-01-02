/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.FamilleArticleStatDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.TUser;
import java.util.List;
import javax.ejb.Local;
import org.apache.commons.lang3.tuple.Pair;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.VingtQuatreVingtType;

/**
 *
 * @author DICI
 */
@Local
public interface FamilleArticleService {

    Pair<FamilleArticleStatDTO, List<FamilleArticleStatDTO>> statistiqueParFamilleArticle(String dtStart, String dtEnd,
            String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste);

    JSONObject statistiqueParFamilleArticleView(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste) throws JSONException;

    List<VenteDetailsDTO> geVingtQuatreVingt(String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste, int start, int limit, boolean all, VingtQuatreVingtType vingtQuatreVingtType,
            Integer topN);

    /** Variante avec filtre sur le stock TOTAL (rayon + reserve), operateurs identiques a la classification ABC. */
    List<VenteDetailsDTO> geVingtQuatreVingt(String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste, int start, int limit, boolean all, VingtQuatreVingtType vingtQuatreVingtType,
            Integer topN, String stockFilter, Integer stockMin);

    JSONObject geVingtQuatreVingt(String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste, int start, int limit, VingtQuatreVingtType vingtQuatreVingtType, Integer topN,
            String stockFilter, Integer stockMin);

    Pair<FamilleArticleStatDTO, List<FamilleArticleStatDTO>> statistiqueParRayons(String dtStart, String dtEnd,
            String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste);

    Pair<FamilleArticleStatDTO, List<FamilleArticleStatDTO>> statistiqueParGrossistes(String dtStart, String dtEnd,
            String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste);

    JSONObject statistiqueParRayonsView(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste) throws JSONException;

    JSONObject statistiqueParGrossistesView(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste) throws JSONException;

    /**
     * Comparaison par famille de periodes completes : 3 ou 6 derniers mois, 2 ou 3 dernieres annees (02/01/2027).
     *
     * @param choix
     *            MOIS_3, MOIS_6, ANS_2 ou ANS_3
     * @param enCours
     *            ajoute le mois ou l'annee en cours en derniere colonne
     */
    JSONObject comparaisonFamillesVeto(String choix, boolean enCours, String query, TUser u, String codeRayon,
            String codeGrossiste) throws JSONException;

    /** {@code cumul} : cumul de l'annee de chaque famille ; l'ecran ne l'affiche pas et s'en passe (02/01/2027). */
    JSONObject statistiqueParFamilleArticleViewVeto(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, boolean cumul) throws JSONException;

    Pair<FamilleArticleStatDTO, List<FamilleArticleStatDTO>> statistiqueParFamilleArticleVeto(String dtStart,
            String dtEnd, String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste);

    byte[] buildVingtQuatreVingtExcel(String dtStart, String dtEnd, String codeFamille, String codeRayon,
            String codeGrossiste, VingtQuatreVingtType vingtQuatreVingtType, Integer topN, String stockFilter,
            Integer stockMin) throws JSONException;

    byte[] buildVingtQuatreVingtCsv(String dtStart, String dtEnd, String codeFamille, String codeRayon,
            String codeGrossiste, VingtQuatreVingtType vingtQuatreVingtType, Integer topN, String stockFilter,
            Integer stockMin) throws JSONException;

    JSONObject createInventaireVingtQuatreVingt(String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste, VingtQuatreVingtType vingtQuatreVingtType, Integer topN, String stockFilter,
            Integer stockMin) throws JSONException;

}
